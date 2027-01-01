import type { ReliveProjectRawTrack, ReliveProjectSettings } from './reliveProjectStore.ts';
import type { RawTrackPoint } from './reliveTrackProcessor.ts';

export interface ReliveSharePayload {
  version: 1;
  title: string;
  engineHint: 'three' | 'maplibre';
  resortId?: string;
  rawTracks: ReliveProjectRawTrack[];
  settings: ReliveProjectSettings;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface ReliveShareResult {
  shareId: string;
  url: string;
  expiresAtMs: number;
  storage: 'remote' | 'local';
}

const SHARE_STORAGE_KEY = 'ski3d_relive_shares_v1';
const DEFAULT_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_POINTS_PER_TRACK = 600;

function decimatePoints(points: ReadonlyArray<RawTrackPoint>, maxPoints: number): RawTrackPoint[] {
  if (points.length <= maxPoints) return [...points];
  const step = (points.length - 1) / (maxPoints - 1);
  const out: RawTrackPoint[] = [];
  for (let i = 0; i < maxPoints; i++) {
    out.push(points[Math.round(i * step)]);
  }
  return out;
}

export function buildReliveSharePayload(params: {
  title: string;
  engineHint: 'three' | 'maplibre';
  resortId?: string;
  rawTracks: ReadonlyArray<ReliveProjectRawTrack>;
  settings: ReliveProjectSettings;
  ttlMs?: number;
}): ReliveSharePayload {
  const now = Date.now();
  return {
    version: 1,
    title: params.title,
    engineHint: params.engineHint,
    resortId: params.resortId,
    rawTracks: params.rawTracks.map((t) => ({
      ...t,
      points: decimatePoints(t.points, MAX_POINTS_PER_TRACK),
    })),
    settings: params.settings,
    createdAtMs: now,
    expiresAtMs: now + (params.ttlMs ?? DEFAULT_TTL_MS),
  };
}

function readLocalShares(): Record<string, ReliveSharePayload> {
  try {
    const raw = localStorage.getItem(SHARE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, ReliveSharePayload>) : {};
  } catch {
    return {};
  }
}

function writeLocalShares(map: Record<string, ReliveSharePayload>): void {
  try {
    localStorage.setItem(SHARE_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function makeShareId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function createShareableReplayLink(
  payload: ReliveSharePayload,
  options?: { uploadEndpoint?: string; baseUrl?: string },
): Promise<ReliveShareResult> {
  const shareId = makeShareId();
  const baseUrl =
    options?.baseUrl ??
    (typeof window !== 'undefined' ? window.location.origin : 'https://app.skiresort3d');
  const endpoint =
    options?.uploadEndpoint ??
    ((import.meta.env.VITE_RELIVE_SHARE_ENDPOINT as string | undefined) ?? '').trim();

  if (endpoint) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shareId, payload }),
    });
    if (!res.ok) {
      throw new Error(`Share upload failed: HTTP ${res.status}`);
    }
    const json = (await res.json().catch(() => ({}))) as { shareId?: string; url?: string };
    const finalId = json.shareId || shareId;
    return {
      shareId: finalId,
      url: json.url || `${baseUrl}/#/replay/${finalId}`,
      expiresAtMs: payload.expiresAtMs,
      storage: 'remote',
    };
  }

  const all = readLocalShares();
  all[shareId] = payload;
  writeLocalShares(all);
  return {
    shareId,
    url: `${baseUrl}/#/replay/${shareId}`,
    expiresAtMs: payload.expiresAtMs,
    storage: 'local',
  };
}

export function loadShareableReplay(
  shareId: string,
  nowMs = Date.now(),
): ReliveSharePayload | null {
  const all = readLocalShares();
  const item = all[shareId];
  if (!item) return null;
  if (item.expiresAtMs <= nowMs) {
    delete all[shareId];
    writeLocalShares(all);
    return null;
  }
  return item;
}

export function revokeShareableReplay(shareId: string): void {
  const all = readLocalShares();
  if (shareId in all) {
    delete all[shareId];
    writeLocalShares(all);
  }
}
