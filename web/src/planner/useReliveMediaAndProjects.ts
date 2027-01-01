import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  clampVideoTrim,
  findActiveMediaAt,
  importMediaFiles,
  type ReliveBgmTrack,
  type ReliveMediaItem,
} from './reliveMedia.ts';
import {
  createReliveProjectId,
  deleteReliveProject,
  listReliveProjects,
  saveReliveProject,
  type ReliveProjectRawTrack,
  type ReliveProjectRecord,
  type ReliveProjectSettings,
} from './reliveProjectStore.ts';
import type { ReliveParticipantTrack, ReliveTimeline } from './reliveTrackProcessor.ts';

export interface UseReliveMediaAndProjectsOptions {
  reliveOpen: boolean;
  timeline: ReliveTimeline;
  elapsedSec: number;
  engineHint: 'three' | 'maplibre';
  resortId?: string;
  getTitle: () => string;
  getRawTracks: () => ReliveProjectRawTrack[];
  getSettings: () => ReliveProjectSettings;
  onLoadProjectData: (record: ReliveProjectRecord) => void;
  onToast?: (msg: string) => void;
  savedToastText?: string;
}

export function useReliveMediaAndProjects({
  reliveOpen,
  timeline,
  elapsedSec,
  engineHint,
  resortId,
  getTitle,
  getRawTracks,
  getSettings,
  onLoadProjectData,
  onToast,
  savedToastText,
}: UseReliveMediaAndProjectsOptions) {
  const [mediaItems, setMediaItems] = useState<ReliveMediaItem[]>([]);
  const [bgm, setBgm] = useState<ReliveBgmTrack | null>(null);
  const [savedProjects, setSavedProjects] = useState<ReliveProjectRecord[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>(() => createReliveProjectId());

  const mediaItemsRef = useRef(mediaItems);
  mediaItemsRef.current = mediaItems;
  const bgmRef = useRef(bgm);
  bgmRef.current = bgm;

  useEffect(() => {
    if (!reliveOpen) return;
    void listReliveProjects()
      .then(setSavedProjects)
      .catch(() => {});
  }, [reliveOpen]);

  const primaryTrack: ReliveParticipantTrack | undefined = useMemo(() => {
    return (
      timeline.participants.find((p) => p.isSelf) ?? timeline.participants[0]
    );
  }, [timeline.participants]);

  const activeMedia = useMemo(
    () => findActiveMediaAt(mediaItems, timeline, elapsedSec),
    [mediaItems, timeline, elapsedSec],
  );

  const importFiles = useCallback(
    async (files: FileList | File[]) => {
      const added = await importMediaFiles(files, primaryTrack, mediaItemsRef.current.length);
      setMediaItems((prev) => [...prev, ...added]);
    },
    [primaryTrack],
  );

  const updateMediaItem = useCallback((id: string, patch: Partial<ReliveMediaItem>) => {
    setMediaItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const merged = { ...item, ...patch };
        if (merged.kind === 'video') {
          const clamped = clampVideoTrim(
            merged.trimStartSec,
            merged.trimDurationSec,
            merged.mediaDurationSec,
          );
          merged.trimStartSec = clamped.trimStartSec;
          merged.trimDurationSec = clamped.trimDurationSec;
        }
        return merged;
      }),
    );
  }, []);

  const moveMediaItem = useCallback((id: string, dir: -1 | 1) => {
    setMediaItems((prev) => {
      const idx = prev.findIndex((i) => i.id === id);
      if (idx < 0) return prev;
      const nextIdx = idx + dir;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  }, []);

  const deleteMediaItem = useCallback((id: string) => {
    setMediaItems((prev) => {
      const found = prev.find((i) => i.id === id);
      if (found?.url?.startsWith('blob:')) {
        URL.revokeObjectURL(found.url);
      }
      return prev.filter((i) => i.id !== id);
    });
  }, []);

  const selectBgmFile = useCallback((file: File) => {
    setBgm((prev) => {
      if (prev?.url?.startsWith('blob:')) URL.revokeObjectURL(prev.url);
      return {
        id: `bgm-${Date.now()}`,
        name: file.name,
        url: URL.createObjectURL(file),
        mimeType: file.type || 'audio/mpeg',
        volume: prev?.volume ?? 0.65,
      };
    });
  }, []);

  const clearBgm = useCallback(() => {
    setBgm((prev) => {
      if (prev?.url?.startsWith('blob:')) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  const setBgmVolume = useCallback((volume: number) => {
    setBgm((prev) => (prev ? { ...prev, volume: Math.max(0, Math.min(1, volume)) } : null));
  }, []);

  const saveCurrentProject = useCallback(async () => {
    const now = Date.now();
    const record: ReliveProjectRecord = {
      id: activeProjectId,
      title: getTitle(),
      engineHint,
      resortId,
      rawTracks: getRawTracks(),
      mediaItems: mediaItemsRef.current,
      bgm: bgmRef.current,
      settings: getSettings(),
      createdAtMs: now,
      updatedAtMs: now,
    };
    await saveReliveProject(record);
    const list = await listReliveProjects();
    setSavedProjects(list);
    if (savedToastText && onToast) onToast(savedToastText);
  }, [activeProjectId, engineHint, getRawTracks, getSettings, getTitle, onToast, resortId, savedToastText]);

  const loadProject = useCallback(
    (record: ReliveProjectRecord) => {
      setActiveProjectId(record.id);
      onLoadProjectData(record);
      const retainedUrls = new Set(
        record.mediaItems.map((m) => m.url).filter((u): u is string => Boolean(u)),
      );
      setMediaItems((prev) => {
        for (const item of prev) {
          if (item.url?.startsWith('blob:') && !retainedUrls.has(item.url)) {
            URL.revokeObjectURL(item.url);
          }
        }
        return record.mediaItems.map((m) => ({
          ...m,
          url: m.url ?? '',
        }));
      });
      setBgm((prev) => {
        const nextUrl = record.bgm?.url;
        if (prev?.url?.startsWith('blob:') && prev.url !== nextUrl) {
          URL.revokeObjectURL(prev.url);
        }
        return record.bgm && record.bgm.url ? { ...record.bgm, url: record.bgm.url } : null;
      });
    },
    [onLoadProjectData],
  );

  const removeSavedProject = useCallback(async (id: string) => {
    await deleteReliveProject(id);
    const list = await listReliveProjects();
    setSavedProjects(list);
  }, []);

  // Revoke blob URLs cleanly on unmount
  useEffect(() => {
    return () => {
      mediaItemsRef.current.forEach((m) => {
        if (m.url?.startsWith('blob:')) URL.revokeObjectURL(m.url);
      });
      if (bgmRef.current?.url?.startsWith('blob:')) {
        URL.revokeObjectURL(bgmRef.current.url);
      }
    };
  }, []);

  return {
    mediaItems,
    bgm,
    activeMedia,
    savedProjects,
    importFiles,
    updateMediaItem,
    moveMediaItem,
    deleteMediaItem,
    selectBgmFile,
    clearBgm,
    setBgmVolume,
    saveCurrentProject,
    loadProject,
    removeSavedProject,
  };
}
