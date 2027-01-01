import { useEffect, useState } from 'react';
import { Icon } from '../../icons.tsx';
import type { Resort3dMessages } from '../../locales.ts';
import type { Ski3dViewerHandle } from './resortViewTypes.ts';

export interface FlightHudProps {
  m: Resort3dMessages;
  viewer: Ski3dViewerHandle;
  names: string[];
  onStop: () => void;
}

export function FlightHud({ m, viewer, names, onStop }: FlightHudProps) {
  const [flight, setFlight] = useState<{ t: number; index: number; playing: boolean }>({
    t: 0,
    index: 0,
    playing: true,
  });

  useEffect(() => {
    const unsubscribe = viewer.on('flight', (payload) => {
      const next = payload as { t: number; index: number; playing: boolean };
      if (next && typeof next.t === 'number') {
        setFlight(next);
      }
    });
    return () => unsubscribe();
  }, [viewer]);

  const percent = Math.round(flight.t * 100);
  const progressStop = `calc(11px + (100% - 22px) * ${flight.t})`;

  return (
    <div className="r3d-flight-card">
      <div className="r3d-flight-top">
        <b aria-live="polite" className="r3d-flight-name">
          {names[flight.index] ?? ''}
        </b>
        <button type="button" onClick={onStop} className="r3d-flight-stop">
          {m.flight.stop}
        </button>
      </div>
      <div className="r3d-flight-bottom">
        <button
          type="button"
          aria-label={flight.playing ? m.flight.pause : m.flight.play}
          onClick={() => void viewer.controlFlight({ action: 'toggle' })}
          className="r3d-flight-play"
        >
          <Icon name={flight.playing ? 'pause' : 'play'} width={18} height={18} />
        </button>
        <input
          type="range"
          min={0}
          max={1000}
          value={Math.round(flight.t * 1000)}
          aria-label={m.flight.progress}
          onChange={(event) =>
            void viewer.seekFlight({ t: Number(event.target.value) / 1000 })
          }
          style={{
            background: `linear-gradient(to right, #1d5c99 ${progressStop}, #d7e5ef ${progressStop}) center / 100% 5px no-repeat`,
          }}
          className="r3d-flight-range"
        />
        <small className="r3d-flight-pct">{percent}%</small>
      </div>
    </div>
  );
}
