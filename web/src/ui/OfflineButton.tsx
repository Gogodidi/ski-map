import { Check, Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { downloadForOffline, readOfflineState, type OfflineState } from '../core/offline.ts';
import { useMessages } from './i18n.tsx';

interface OfflineMessages {
  missing: string;
  outdated: string;
  ready: string;
  downloading: string;
  failed: string;
}

export function OfflineButton() {
  const m = useMessages<OfflineMessages>('offline');
  const [state, setState] = useState<OfflineState>('unsupported');
  const [progress, setProgress] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void readOfflineState().then(setState, () => setState('unsupported'));
  }, []);

  if (state === 'unsupported') return null;

  const download = async () => {
    setFailed(false);
    setProgress(0);
    try {
      await downloadForOffline(setProgress);
      setState('ready');
    } catch (err) {
      console.error('Offline download failed', err);
      setFailed(true);
    } finally {
      setProgress(null);
    }
  };

  const busy = progress !== null;
  const label = busy
    ? `${m.downloading} ${Math.round(progress * 100)}%`
    : failed
      ? m.failed
      : m[state];

  const ready = state === 'ready' && !busy;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`offline-btn ${ready ? 'is-ready' : ''}`}
      disabled={busy || state === 'ready'}
      onClick={() => void download()}
    >
      {ready ? <Check size={16} aria-hidden /> : <Download size={16} aria-hidden />}
      <span className="offline-btn-label">{label}</span>
      <span className="offline-btn-short" aria-live="polite">
        {busy ? `${Math.round(progress * 100)}%` : ''}
      </span>
    </button>
  );
}
