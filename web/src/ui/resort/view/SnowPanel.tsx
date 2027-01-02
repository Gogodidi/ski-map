import { ChevronRight, ExternalLink, Snowflake } from 'lucide-react';
import type { ConditionSource } from '../../../data/resortConditions.ts';
import { isFreshlyGroomed, isFromToday, resortTime, type SnowReport } from '../../../data/snowReport.ts';
import { cx } from '../../cx.ts';
import { useFormat, useLocale } from '../../i18n.tsx';
import { SNOW_MESSAGES, type SnowMessages } from './snowMessages.ts';
import './snow.css';

const cm = (value: number | null, m: SnowMessages) => (value === null ? m.noData : `${value} cm`);
const shortDay = (day: string) => day.split('-').slice(1).map(Number).join('/');

/** Calm, careful, dangerous: the number and the word say the rest. */
const tone = (level: number) => (level >= 4 ? 'is-high' : level >= 2 ? 'is-mid' : 'is-low');

/** One row in the half-open drawer: what matters before choosing where to ski. */
export function SnowRow({
  sources,
  onOpen,
  now = Date.now(),
}: {
  sources: readonly ConditionSource[] | null;
  onOpen: () => void;
  now?: number;
}) {
  const m = SNOW_MESSAGES[useLocale()];
  const today = (sources ?? []).flatMap((s) => (s.snow && isFromToday(s.snow, now) ? [s.snow] : []));
  const levels = today.flatMap((snow) => (snow.avalanche === null ? [] : [snow.avalanche]));
  const fresh = today.flatMap((snow) => snow.places.flatMap((p) => (p.freshCm === null ? [] : [p.freshCm])));
  const depths = today.flatMap((snow) => snow.places.flatMap((p) => (p.totalCm === null ? [] : [p.totalCm])));
  const worst = levels.length > 0 ? Math.max(...levels) : null;
  return (
    <button type="button" className="md-tile snow-row" onClick={onOpen}>
      <Snowflake size={20} aria-hidden />
      <b>{m.title}</b>
      {fresh.length > 0 && (
        <span>
          {m.fresh} {Math.max(...fresh)} cm
        </span>
      )}
      {fresh.length === 0 && worst === null && depths.length > 0 && (
        <span>
          {m.depth} {Math.max(...depths)} cm
        </span>
      )}
      {worst !== null && (
        <span className={cx('snow-level', tone(worst))}>
          {m.avalanche} {worst}/5
        </span>
      )}
      <ChevronRight size={20} aria-hidden className="snow-row-go" />
    </button>
  );
}

export function SnowPanel({
  sources,
  now = Date.now(),
}: {
  sources: readonly ConditionSource[] | null;
  now?: number;
}) {
  const m = SNOW_MESSAGES[useLocale()];
  if (!sources) {
    return (
      <p role="status" className="snow-note">
        {m.loading}
      </p>
    );
  }
  return (
    <div className="snow-panel">
      <p className="snow-note">{m.avalancheNote}</p>
      {sources.map((source) => (
        <ResortSnow key={source.id} m={m} source={source} now={now} />
      ))}
    </div>
  );
}

function ResortSnow({ m, source, now }: { m: SnowMessages; source: ConditionSource; now: number }) {
  const format = useFormat();
  const { snow } = source;
  const cams = snow ? [...snow.webcams, ...(snow.webcamsUrl ? [{ name: m.allWebcams, url: snow.webcamsUrl }] : [])] : [];
  const groomed = source.items.filter((i) => i.kind === 'run' && isFreshlyGroomed(i.groomedOn, now));
  return (
    <section className="snow-resort" aria-label={source.name}>
      <h3>{source.name}</h3>
      {snow ? <SnowFacts m={m} snow={snow} now={now} /> : <p className="snow-note">{m.noData}</p>}
      {groomed.length > 0 && (
        <p className="snow-groomed">
          <b className="snow-label">{m.groomed}</b>
          {groomed.map((run) => `${run.name} ${shortDay(run.groomedOn ?? '')}`).join(' · ')}
        </p>
      )}
      {cams.length > 0 && <p className="snow-label">{m.webcams}</p>}
      {cams.length > 0 && (
        <div className="snow-cams" role="group" aria-label={`${source.name} ${m.webcams}`}>
          {cams.map((cam) => (
            <a key={cam.url} href={cam.url} target="_blank" rel="noreferrer">
              {cam.name}
            </a>
          ))}
        </div>
      )}
      <a className="snow-source" href={snow?.url ?? source.url} target="_blank" rel="noreferrer">
        {format(m.website, { resort: source.name })}
        <ExternalLink size={14} aria-hidden />
      </a>
    </section>
  );
}

function SnowFacts({ m, snow, now }: { m: SnowMessages; snow: SnowReport; now: number }) {
  const format = useFormat();
  const time =
    snow.at === null
      ? null
      : snow.statedAt === null
        ? format(m.read, { time: resortTime(snow.at) })
        : format(m.updated, { time: resortTime(snow.at), stated: resortTime(snow.statedAt) });
  const anyFresh = snow.places.some((p) => p.freshCm !== null);
  return (
    <>
      <p className="snow-note">
        {!isFromToday(snow, now) && <b className="snow-old">{m.old}</b>}
        {time}
      </p>
      <dl className="snow-facts">
        <div>
          <dt>{m.avalanche}</dt>
          <dd>
            {snow.avalanche === null ? (
              m.noData
            ) : (
              <span className={cx('snow-level', tone(snow.avalanche))}>
                {snow.avalanche}/5 {m.levels[snow.avalanche - 1]}
              </span>
            )}
          </dd>
        </div>
        {snow.places.map((place) => (
          <div key={place.name}>
            <dt>
              {m.depth} · {place.name}
              {place.altitude && !place.name.includes(String(place.altitude)) ? ` ${place.altitude} m` : ''}
            </dt>
            <dd>{cm(place.totalCm, m)}</dd>
          </div>
        ))}
        {anyFresh ? (
          snow.places
            .filter((place) => place.freshCm !== null)
            .map((place) => (
              <div key={place.name}>
                <dt>
                  {m.fresh} · {place.name}
                  {place.lastSnow && <small>{format(m.lastSnow, { day: shortDay(place.lastSnow) })}</small>}
                </dt>
                <dd>{cm(place.freshCm, m)}</dd>
              </div>
            ))
        ) : (
          <div>
            <dt>{m.fresh}</dt>
            <dd>{m.noData}</dd>
          </div>
        )}
      </dl>
    </>
  );
}
