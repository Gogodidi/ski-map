export interface WatchLastLocation {
  lat: number;
  lon: number;
  ele?: number | null;
  speedMps?: number | null;
  headingDeg?: number | null;
  batteryPct?: number | null;
  updatedAtMs: number;
}

export interface WatchSessionData {
  ownerUid?: string;
  skierName: string;
  resortId?: string | null;
  resortName?: string;
  status: 'active' | 'sos' | 'safe_returned' | string;
  startedAtMs: number;
  expectedReturnAtMs?: number;
  bufferMinutes?: number;
  note?: string;
  patrolPhone?: string | null;
  endedAtMs?: number | null;
  lastLocation?: WatchLastLocation | null;
}

export type WatchConnectionState =
  | 'loading'
  | 'unconfigured'
  | 'not_found'
  | 'live'
  | 'offline_stale'
  | 'overdue'
  | 'sos'
  | 'safe_returned';

export const DEFAULT_FIREBASE_RTDB_URL = '';

export const WATCH_STALE_THRESHOLD_MS = 120_000; // 2 minutes without update -> offline_stale

export function getFirebaseRtdbUrl(): string {
  const fromEnv =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_FIREBASE_RTDB_URL as string | undefined)
      : undefined;
  return (fromEnv?.trim() || DEFAULT_FIREBASE_RTDB_URL).replace(/\/+$/, '');
}

export function computeWatchState(
  session: WatchSessionData | null,
  nowMs: number = Date.now(),
): WatchConnectionState {
  if (!session) return 'not_found';
  if (session.status === 'safe_returned') return 'safe_returned';
  if (session.status === 'sos') return 'sos';

  const expected = session.expectedReturnAtMs;
  const bufferMin = session.bufferMinutes ?? 30;
  if (typeof expected === 'number' && Number.isFinite(expected)) {
    if (nowMs > expected + bufferMin * 60_000) {
      return 'overdue';
    }
  }

  const last = session.lastLocation;
  if (last && Number.isFinite(last.updatedAtMs)) {
    if (nowMs - last.updatedAtMs >= WATCH_STALE_THRESHOLD_MS) {
      return 'offline_stale';
    }
  }
  return 'live';
}

export function applyRtdbPatch(
  prev: WatchSessionData | null,
  path: string,
  data: unknown,
): WatchSessionData | null {
  const normPath = (path || '/').trim();
  if (normPath === '/' || normPath === '') {
    if (data === null || typeof data !== 'object') return null;
    return data as WatchSessionData;
  }
  if (!prev) return null;
  const next: WatchSessionData = { ...prev };
  if (normPath === '/lastLocation') {
    next.lastLocation = data && typeof data === 'object' ? (data as WatchLastLocation) : null;
    return next;
  }
  if (normPath.startsWith('/lastLocation/')) {
    const key = normPath.slice('/lastLocation/'.length);
    next.lastLocation = {
      ...(next.lastLocation ?? { lat: 0, lon: 0, updatedAtMs: 0 }),
      [key]: data,
    } as WatchLastLocation;
    return next;
  }
  const topKey = normPath.replace(/^\/+/, '');
  if (!topKey.includes('/')) {
    (next as unknown as Record<string, unknown>)[topKey] = data;
  }
  return next;
}

export function watchPinColorForState(state: WatchConnectionState): string {
  switch (state) {
    case 'live':
      return '#16a34a';
    case 'offline_stale':
      return '#d97706';
    case 'overdue':
    case 'sos':
      return '#dc2626';
    case 'safe_returned':
      return '#2563eb';
    default:
      return '#64748b';
  }
}

export interface WatchSubscribeOptions {
  rtdbUrl?: string;
  pollIntervalMs?: number;
}

export function subscribeWatchSession(
  token: string,
  onUpdate: (session: WatchSessionData | null, error?: Error | null) => void,
  options: WatchSubscribeOptions = {},
): () => void {
  const rtdbUrl = (options.rtdbUrl !== undefined ? options.rtdbUrl : getFirebaseRtdbUrl()).replace(/\/+$/, '');
  if (!rtdbUrl) {
    onUpdate(null, new Error('VITE_FIREBASE_RTDB_URL is not configured'));
    return () => {};
  }
  const pollIntervalMs = options.pollIntervalMs ?? 10_000;
  const url = `${rtdbUrl}/watchSessions/${encodeURIComponent(token)}.json`;

  let closed = false;
  let current: WatchSessionData | null = null;
  let es: EventSource | null = null;
  let pollTimer: number | null = null;

  const emit = (next: WatchSessionData | null, err: Error | null = null) => {
    if (closed) return;
    current = next;
    onUpdate(next, err);
  };

  const fetchOnce = async () => {
    try {
      const resp = await fetch(url, { cache: 'no-store' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = (await resp.json()) as WatchSessionData | null;
      emit(json && typeof json === 'object' ? json : null, null);
    } catch (err) {
      emit(current, err instanceof Error ? err : new Error(String(err)));
    }
  };

  const startPolling = () => {
    if (closed || pollTimer !== null) return;
    void fetchOnce();
    pollTimer = window.setInterval(() => {
      void fetchOnce();
    }, pollIntervalMs);
  };

  if (typeof EventSource !== 'undefined') {
    try {
      es = new EventSource(url);
      es.addEventListener('put', (evt) => {
        try {
          const payload = JSON.parse((evt as MessageEvent).data) as { path: string; data: unknown };
          const merged = applyRtdbPatch(current, payload.path, payload.data);
          emit(merged, null);
        } catch {
          void fetchOnce();
        }
      });
      es.addEventListener('patch', (evt) => {
        try {
          const payload = JSON.parse((evt as MessageEvent).data) as { path: string; data: unknown };
          if (payload.path === '/' && payload.data && typeof payload.data === 'object') {
            emit({ ...(current ?? ({} as WatchSessionData)), ...(payload.data as Partial<WatchSessionData>) }, null);
          } else {
            emit(applyRtdbPatch(current, payload.path, payload.data), null);
          }
        } catch {
          void fetchOnce();
        }
      });
      es.onerror = () => {
        // Fallback to REST polling whenever SSE is unavailable or interrupted
        if (es) {
          es.close();
          es = null;
        }
        startPolling();
      };
    } catch {
      startPolling();
    }
  } else {
    startPolling();
  }

  return () => {
    closed = true;
    if (es) {
      es.close();
      es = null;
    }
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
  };
}

export function formatMinutesAgo(msAgo: number, locale: string): string {
  const secs = Math.max(0, Math.round(msAgo / 1000));
  if (secs < 60) {
    if (locale === 'ja') return `${secs}秒前`;
    if (locale === 'en') return `${secs}s ago`;
    if (locale === 'fr') return `il y a ${secs} s`;
    return `${secs} 秒前`;
  }
  const mins = Math.round(secs / 60);
  if (mins < 60) {
    if (locale === 'ja') return `${mins}分前`;
    if (locale === 'en') return `${mins}m ago`;
    if (locale === 'fr') return `il y a ${mins} min`;
    return `${mins} 分鐘前`;
  }
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (locale === 'ja') return `${hrs}時間${rem}分前`;
  if (locale === 'en') return `${hrs}h ${rem}m ago`;
  if (locale === 'fr') return `il y a ${hrs} h ${rem} min`;
  return `${hrs} 小時 ${rem} 分前`;
}

export function readWatchTokenFromUrl(search: string = window.location.search): string | null {
  const params = new URLSearchParams(search);
  const token = params.get('watch')?.trim();
  return token ? token : null;
}

export const parseWatchTokenFromSearch = readWatchTokenFromUrl;
