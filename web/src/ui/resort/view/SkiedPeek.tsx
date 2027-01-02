import { X } from 'lucide-react';
import { formatTemplate } from '../../i18n.tsx';
import { formatLength } from './resortViewTypes.ts';
import type { SkiedMessages } from './skiedMessages.ts';
import type { SkiedController } from './useSkied.ts';
import './dayRoute.css';
import './skied.css';

/** Stays low under the map while someone looks at a day and fills in what is missing. */
export function SkiedPeek({ m, skied }: { m: SkiedMessages; skied: SkiedController }) {
  const { shown, rides, totals } = skied;
  if (!shown) return null;
  const empty = shown.tracks.length === 0;
  return (
    <div className="dr-peek">
      <div className="dr-head">
        <b>{shown.title}</b>
        <button type="button" className="md-text-btn" onClick={skied.close}>
          {m.done}
        </button>
      </div>
      {empty ? (
        <p className="dr-hint">{m.nothing}</p>
      ) : (
        <p className="sk-key">
          <span className="sk-line" aria-hidden /> {m.recorded}
          {rides.length > 0 && (
            <>
              <span className="sk-line is-filled" aria-hidden /> {m.filled}
            </>
          )}
        </p>
      )}
      {rides.length > 0 && (
        <ol className="dr-strip">
          {rides.map((ride, i) => {
            const name = skied.nameOf(ride.stop);
            return (
              <li key={i}>
                {skied.editable ? (
                  <button
                    type="button"
                    className={ride.missing ? 'dr-chip has-problem' : 'dr-chip'}
                    aria-label={formatTemplate(m.takeOut, { name })}
                    title={ride.missing ? m.missing : undefined}
                    onClick={() => skied.remove(i)}
                  >
                    <span>{name}</span>
                    <X size={16} aria-hidden />
                  </button>
                ) : (
                  <span className="dr-chip sk-fixed">
                    <span>{name}</span>
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {totals && totals.runs + totals.lifts > 0 && (
        <p className="dr-stats">
          {totals.runs > 0
            ? formatTemplate(m.stats, {
                runs: totals.runs,
                km: formatLength(totals.distanceM),
                drop: totals.dropM,
              })
            : formatTemplate(m.liftsOnly, { lifts: totals.lifts })}
        </p>
      )}
      {skied.editable && <p className="dr-hint">{m.hint}</p>}
    </div>
  );
}
