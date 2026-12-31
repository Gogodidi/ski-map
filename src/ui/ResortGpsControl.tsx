import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ensureSkiResortBridge, type BridgeLocation } from '../core/androidBridge.ts';
import { GoogleMyLocationIcon } from './GpsIcon.tsx';
import type { Resort3dMessages } from './locales.ts';

type GpsState = 'idle' | 'locating' | 'active' | 'outOfBounds';

interface FocusResult {
  inBounds: boolean;
  distanceKm: number | null;
  elevation: number | null;
}

interface ResortViewerLike {
  focusUserLocation?: (loc?: BridgeLocation) => FocusResult;
  setUserLocation?: (loc: BridgeLocation | null) => void;
}

interface ResortGpsControlProps {
  m: Resort3dMessages;
  viewer: ResortViewerLike;
}

function fmt(tpl: string, vars: Record<string, string | number>): string {
  return tpl.replace(/\{\{(\w+)\}\}/g, (_, k) =>
    Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : `{{${k}}}`,
  );
}

/**
 * Google Maps style "My Location" floating button & live watchPosition controller
 * for the Three.js 3D Ski Resort view.
 */
export function ResortGpsControl({ m, viewer }: ResortGpsControlProps) {
  const [gpsState, setGpsState] = useState<GpsState>('idle');
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);
  const [portalHost, setPortalHost] = useState<HTMLElement | null>(null);

  const btnRef = useRef<HTMLButtonElement | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const hasCenteredRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);
  const lastLocRef = useRef<BridgeLocation | null>(null);
  const mRef = useRef(m);
  mRef.current = m;

  // Locate the 3D resort shell container so active pill & toast sit cleanly at top-center
  useEffect(() => {
    const el = btnRef.current;
    if (!el) return;
    const shell = el.closest('.resort-view-shell') as HTMLElement | null;
    const root =
      (shell?.firstElementChild as HTMLElement | null) ??
      (el.parentElement?.parentElement?.parentElement as HTMLElement | null) ??
      document.body;
    setPortalHost(root);
  }, []);

  const showToast = useCallback((text: string, isError = false, ms = 3600) => {
    setToast({ text, isError });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, ms);
  }, []);

  const stopWatch = useCallback((clearBlueDot = false) => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    watchIdRef.current = null;
    hasCenteredRef.current = false;
    setGpsState('idle');
    if (clearBlueDot) {
      lastLocRef.current = null;
      ensureSkiResortBridge().setUserLocation(null);
    }
  }, []);

  // Clean up live watchPosition on unmount to save battery
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleClick = useCallback(() => {
    const gpsMsg = mRef.current.gps;

    // If already actively tracking, immediately re-center 3D camera onto the user's blue dot
    if (gpsState === 'active' && lastLocRef.current) {
      const res = viewer.focusUserLocation?.(lastLocRef.current);
      if (res && !res.inBounds) {
        stopWatch(false);
        setGpsState('outOfBounds');
        showToast(
          fmt(gpsMsg.outOfBounds, { km: res.distanceKm !== null ? res.distanceKm.toFixed(1) : '?' }),
          false,
          4500,
        );
      }
      return;
    }

    // If currently locating (or watcher already running), let user tap again to cancel
    if (gpsState === 'locating' || watchIdRef.current !== null) {
      stopWatch(false);
      return;
    }

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      showToast(gpsMsg.httpsRequired, true, 4500);
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showToast(gpsMsg.unsupported, true, 4500);
      return;
    }

    setGpsState('locating');
    hasCenteredRef.current = false;
    showToast(gpsMsg.locating, false, 2600);

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        if (!mountedRef.current) return;
        const liveMsg = mRef.current.gps;
        const { latitude: lat, longitude: lon, altitude, heading, accuracy } = pos.coords;
        const loc: BridgeLocation = {
          lat,
          lon,
          ele: typeof altitude === 'number' && Number.isFinite(altitude) ? altitude : undefined,
          heading: typeof heading === 'number' && Number.isFinite(heading) ? heading : undefined,
          accuracy: typeof accuracy === 'number' && Number.isFinite(accuracy) ? accuracy : undefined,
        };
        lastLocRef.current = loc;
        ensureSkiResortBridge().setUserLocation(loc);

        if (!hasCenteredRef.current) {
          hasCenteredRef.current = true;
          const res = viewer.focusUserLocation?.(loc);
          if (res && !res.inBounds) {
            if (watchIdRef.current !== null) {
              navigator.geolocation.clearWatch(watchIdRef.current);
              watchIdRef.current = null;
            }
            setGpsState('outOfBounds');
            showToast(
              fmt(liveMsg.outOfBounds, {
                km: res.distanceKm !== null ? res.distanceKm.toFixed(1) : '?',
              }),
              false,
              5000,
            );
            return;
          }
          setGpsState('active');
          const ele = res?.elevation ?? (loc.ele !== undefined ? Math.round(loc.ele) : null);
          const acc = loc.accuracy !== undefined ? Math.round(loc.accuracy) : null;
          if (ele !== null && acc !== null) {
            showToast(fmt(liveMsg.locatedToast, { ele, acc }), false, 3600);
          }
        }
      },
      (err) => {
        if (!mountedRef.current) return;
        const liveMsg = mRef.current.gps;
        if (watchIdRef.current !== null && navigator.geolocation) {
          navigator.geolocation.clearWatch(watchIdRef.current);
          watchIdRef.current = null;
        }
        setGpsState('idle');
        if (err.code === 1 /* PERMISSION_DENIED */) {
          showToast(liveMsg.permissionDenied, true, 4800);
        } else {
          showToast(liveMsg.unavailable, true, 4500);
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 5000,
        timeout: 15000,
      },
    );
  }, [gpsState, showToast, stopWatch, viewer]);

  const label =
    gpsState === 'active'
      ? m.gps.recenter
      : gpsState === 'locating'
        ? m.gps.locating
        : m.gps.locate;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={label}
        aria-pressed={gpsState === 'active' || gpsState === 'locating'}
        title={label}
        onClick={handleClick}
        className={`gps-locate-btn ${
          gpsState === 'locating'
            ? 'is-locating'
            : gpsState === 'active'
              ? 'is-active'
              : gpsState === 'outOfBounds'
                ? 'is-out'
                : ''
        }`}
      >
        <GoogleMyLocationIcon size={21} />
      </button>

      {portalHost &&
        createPortal(
          <>
            {gpsState === 'active' && (
              <div className="gps-active-pill" role="status">
                <span className="gps-active-dot" aria-hidden="true" />
                <span>{m.gps.activeLabel}</span>
                <button
                  type="button"
                  className="gps-stop-btn"
                  onClick={() => stopWatch(true)}
                >
                  {m.gps.stop}
                </button>
              </div>
            )}
            {toast && (
              <div
                className={`gps-status-toast ${toast.isError ? 'is-error' : ''}`}
                role="status"
                aria-live="polite"
              >
                {toast.text}
              </div>
            )}
          </>,
          portalHost,
        )}
    </>
  );
}
