import type {
  RawTrackPoint,
  ReliveTrackSummary,
  ReliveActivityMode,
  ReliveColorMode,
  ReliveFocusMode,
} from './reliveTrackProcessor.ts';
import type {
  ReliveBgmTrack,
  ReliveMediaDisplayMode,
  ReliveMediaItem,
} from './reliveMedia.ts';

export interface ReliveProjectSettings {
  targetDurationSec: number | null;
  playbackRate: number;
  colorMode: ReliveColorMode;
  skipLifts: boolean;
  privacyMaskMeters: number;
  focusMode: ReliveFocusMode;
  focusParticipantId?: string;
  mediaDisplayMode?: ReliveMediaDisplayMode;
}

export interface ReliveProjectRawTrack {
  id: string;
  name: string;
  color: string;
  isSelf: boolean;
  activityMode: ReliveActivityMode;
  points: RawTrackPoint[];
  summary?: ReliveTrackSummary;
  turnsEstimated?: boolean;
}

export interface ReliveProjectRecord {
  id: string;
  title: string;
  engineHint: 'three' | 'maplibre';
  resortId?: string;
  rawTracks: ReliveProjectRawTrack[];
  mediaItems: Array<Omit<ReliveMediaItem, 'url'> & { url?: string }>;
  bgm: (Omit<ReliveBgmTrack, 'url'> & { url?: string }) | null;
  settings: ReliveProjectSettings;
  createdAtMs: number;
  updatedAtMs: number;
}

const DB_NAME = 'ski3d_relive_projects_v1';
const DB_VERSION = 1;
const STORE_NAME = 'projects';

const memoryFallback = new Map<string, ReliveProjectRecord>();

export function createReliveProjectId(prefix = 'relive'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function getAndroidProjectHost() {
  if (typeof window === 'undefined') return null;
  const host = window.AndroidHost;
  if (host?.onSaveReliveProject && host.onLoadReliveProjects) {
    return host;
  }
  return null;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
}

export async function saveReliveProject(record: ReliveProjectRecord): Promise<void> {
  const sanitized: ReliveProjectRecord = {
    ...record,
    updatedAtMs: Date.now(),
    // Never persist ephemeral blob: URLs across sessions
    mediaItems: record.mediaItems.map((m) => {
      const { url, ...rest } = m;
      return url && !url.startsWith('blob:') ? { ...rest, url } : rest;
    }),
    bgm: record.bgm
      ? (() => {
          const { url, ...rest } = record.bgm!;
          return url && !url.startsWith('blob:') ? { ...rest, url } : rest;
        })()
      : null,
  };

  const androidHost = getAndroidProjectHost();
  if (androidHost) {
    androidHost.onSaveReliveProject!(JSON.stringify(sanitized));
    return;
  }

  if (!hasIndexedDb()) {
    memoryFallback.set(sanitized.id, sanitized);
    return;
  }

  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(sanitized);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB put failed'));
    });
  } finally {
    db.close();
  }
}

export async function listReliveProjects(): Promise<ReliveProjectRecord[]> {
  const androidHost = getAndroidProjectHost();
  if (androidHost) {
    try {
      const parsed = JSON.parse(androidHost.onLoadReliveProjects!() || '[]') as ReliveProjectRecord[];
      return Array.isArray(parsed)
        ? parsed.sort((a, b) => b.updatedAtMs - a.updatedAtMs)
        : [];
    } catch {
      return [];
    }
  }

  if (!hasIndexedDb()) {
    return Array.from(memoryFallback.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  }
  const db = await openDb();
  try {
    const items = await new Promise<ReliveProjectRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as ReliveProjectRecord[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB getAll failed'));
    });
    return items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } finally {
    db.close();
  }
}

export async function loadReliveProject(id: string): Promise<ReliveProjectRecord | null> {
  const androidHost = getAndroidProjectHost();
  if (androidHost) {
    const all = await listReliveProjects();
    return all.find((p) => p.id === id) ?? null;
  }

  if (!hasIndexedDb()) {
    return memoryFallback.get(id) ?? null;
  }
  const db = await openDb();
  try {
    const item = await new Promise<ReliveProjectRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as ReliveProjectRecord | undefined);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB get failed'));
    });
    return item ?? null;
  } finally {
    db.close();
  }
}

export async function deleteReliveProject(id: string): Promise<void> {
  const androidHost = getAndroidProjectHost();
  if (androidHost?.onDeleteReliveProject) {
    androidHost.onDeleteReliveProject(id);
    return;
  }

  if (!hasIndexedDb()) {
    memoryFallback.delete(id);
    return;
  }
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB delete failed'));
    });
  } finally {
    db.close();
  }
}
