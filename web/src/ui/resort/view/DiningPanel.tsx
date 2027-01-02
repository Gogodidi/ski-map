import { useMemo, useState } from 'react';
import { Plus, Utensils } from 'lucide-react';
import {
  alwaysOpensAtNoon,
  inScope,
  mealCounts,
  openingHoursLines,
  servesMeal,
  type DiningInfo,
  type DiningScope,
  type MealType,
} from '../../../data/dining.ts';
import { cx } from '../../cx.ts';
import { useFormat } from '../../i18n.tsx';
import { Icon } from '../../icons.tsx';
import type { Resort3dMessages, SupportedLocale } from '../../locales.ts';
import { poiNames, poiTitle, spacedLiftName } from './ResortPanels.tsx';
import type { CatalogEntry, ResortPoi } from './resortViewTypes.ts';
import { nearestLiftTo, roundMetres, searchLodging } from './StayPanel.tsx';

const LIST_LIMIT = 60;

/** Plain bars and cafés are not where someone looks for lunch, so the card calls them by their own name. */
function venueName(m: Resort3dMessages, dining: DiningInfo): string {
  const [only] = dining.types;
  return dining.types.length === 1 && (only === 'bar' || only === 'cafe' || only === 'bakery')
    ? m.dining.meal[only]
    : m.dining.title;
}

export function DiningPage({
  m,
  locale,
  places,
  entries,
  filter,
  onFilter,
  scope,
  onScope,
  onPick,
}: {
  m: Resort3dMessages;
  locale: SupportedLocale;
  places: readonly ResortPoi[];
  entries: readonly CatalogEntry[];
  filter: MealType | null;
  onFilter: (type: MealType | null) => void;
  scope: DiningScope;
  /** Left out where the resort has only places in the town below. */
  onScope?: (scope: DiningScope) => void;
  onPick: (poi: ResortPoi) => void;
}) {
  const format = useFormat();
  const [query, setQuery] = useState('');
  const shown = useMemo(() => places.filter((poi) => inScope(poi.dining, scope)), [places, scope]);
  const ranked = useMemo(
    () =>
      shown
        .map((poi) => ({ poi, lift: nearestLiftTo(poi, entries, true) }))
        .sort((a, b) => (a.lift?.metres ?? Infinity) - (b.lift?.metres ?? Infinity)),
    [shown, entries],
  );
  const meals = useMemo(() => mealCounts(shown), [shown]);
  const found = useMemo(() => {
    const hits = new Set(searchLodging(shown, query));
    return ranked.filter(({ poi }) => hits.has(poi) && servesMeal(poi.dining, filter));
  }, [ranked, shown, query, filter]);

  return (
    <div className="md-groups st-page">
      {onScope && (
        <div className="dn-scope" role="group" aria-label={m.dining.scope}>
          {(['ski', 'all'] as const).map((key) => (
            <button key={key} type="button" aria-pressed={scope === key} onClick={() => onScope(key)}>
              {m.dining.scopes[key]}
            </button>
          ))}
        </div>
      )}
      {scope === 'ski' && <p className="dn-hint">{m.dining.skiHint}</p>}
      <div className="dn-filter" role="group" aria-label={m.dining.filter}>
        {[{ type: null, count: shown.length }, ...meals].map(({ type, count }) => (
          <button
            key={type ?? 'all'}
            type="button"
            aria-pressed={filter === type}
            className={cx('dn-chip', filter === type && 'is-active')}
            onClick={() => onFilter(type)}
          >
            {type ? m.dining.meal[type] : m.dining.all}
            <small>{count}</small>
          </button>
        ))}
      </div>
      <input
        type="search"
        className="r3d-search-input"
        placeholder={m.dining.search}
        aria-label={m.dining.search}
        value={query}
        enterKeyHint="search"
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
      <p role="status" className="md-group-title st-count">
        {found.length === 0
          ? m.dining.none
          : format(found.length > LIST_LIMIT ? m.dining.countMore : m.dining.count, {
              count: found.length,
              shown: LIST_LIMIT,
            })}
      </p>
      {found.length > 0 && (
        <div className="md-group">
          {found.slice(0, LIST_LIMIT).map(({ poi, lift }) => (
            <button key={poi.id} type="button" className="md-row st-row" onClick={() => onPick(poi)}>
              <span className="st-name">{poiTitle(poi, locale)}</span>
              <span className="st-lift">
                {[
                  poi.dining?.types.map((type) => m.dining.meal[type]).join(m.dining.mealJoin),
                  alwaysOpensAtNoon(poi.dining?.hours) && m.dining.noon,
                  poi.ele && `${poi.ele.toLocaleString(locale)} m`,
                  lift &&
                    format(m.stay.toLift, {
                      lift: spacedLiftName(lift.name, locale),
                      metres: roundMetres(lift.metres).toLocaleString(locale),
                    }),
                ]
                  .filter(Boolean)
                  .join(m.join)}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function DiningCard({
  m,
  locale,
  poi,
  nearestLift,
  addToRoute,
  choose,
  onClose,
}: {
  m: Resort3dMessages;
  locale: SupportedLocale;
  poi: ResortPoi & { dining: DiningInfo };
  /** While a place to meet is being chosen. */
  choose?: { label: string; onChoose: () => void };
  nearestLift: { name: string; metres: number } | null;
  /** Left out where skis don't get to the place, so no route can. */
  addToRoute?: { label: string; onClick: () => void };
  onClose: () => void;
}) {
  const format = useFormat();
  const { dining } = poi;
  const { title, other, otherLang } = poiNames(poi, locale);
  const heading = title ?? m.dining.title;
  const hours = openingHoursLines(dining.hours, m.dining.hoursWords, locale);
  const facts = [
    [
      poi.ele && format(m.dining.elevation, { metres: poi.ele.toLocaleString(locale) }),
      dining.ski !== undefined &&
        format(m.dining.toPiste, { metres: (Math.max(1, Math.round(dining.ski / 10)) * 10).toLocaleString(locale) }),
      nearestLift &&
        format(m.stay.toLift, {
          lift: spacedLiftName(nearestLift.name, locale),
          metres: roundMetres(nearestLift.metres).toLocaleString(locale),
        }),
    ]
      .filter(Boolean)
      .join(m.join),
    dining.extras.map((extra) => m.dining.extra[extra]).join(m.join),
  ].filter((fact): fact is string => Boolean(fact));
  const links = [
    dining.tel && { href: `tel:${dining.tel.replace(/[^\d+]/g, '')}`, text: m.dining.call, label: format(m.dining.callNumber, { tel: dining.tel }) },
    poi.website && /^https?:\/\//i.test(poi.website) && { href: poi.website, text: m.poi.website },
    // By name, so that Google shows the restaurant with its menu and reviews instead of a bare pin
    {
      href: `https://www.google.com/maps/search/${encodeURIComponent(poi.name?.ja ?? heading)}/@${poi.lat},${poi.lon},17z`,
      text: m.dining.googleMaps,
    },
  ].filter((link): link is { href: string; text: string; label?: string } => Boolean(link));

  return (
    <section aria-label={heading} className="r3d-floating-card">
      <div className="r3d-card-head">
        <p className="r3d-card-kicker">
          <span aria-hidden="true" className="r3d-poi-badge is-dining">
            <Utensils size={10} strokeWidth={2.6} />
          </span>
          {venueName(m, dining)}
        </p>
        <button
          type="button"
          aria-label={format(m.spot.closeA11y, { title: heading })}
          onClick={onClose}
          className="r3d-card-close"
        >
          <Icon name="close" width={18} height={18} />
        </button>
      </div>

      <div style={{ marginTop: -4, display: 'flex', flexDirection: 'column' }}>
        <h2 className="r3d-card-title">{heading}</h2>
        {other && (
          <p lang={otherLang} className="r3d-card-sub">
            {other}
          </p>
        )}
      </div>

      {dining.types.length > 0 && (
        <ul className="dn-meals" aria-label={m.dining.filter}>
          {dining.types.map((type) => (
            <li key={type}>{m.dining.meal[type]}</li>
          ))}
        </ul>
      )}

      {(facts.length > 0 || hours) && (
        <ul className="r3d-card-facts">
          {facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
          {hours?.map((line) => <li key={line}>{line}</li>)}
        </ul>
      )}

      {addToRoute && (
        <button type="button" className="r3d-btn-secondary dn-route" onClick={addToRoute.onClick}>
          <Plus size={18} aria-hidden="true" />
          {addToRoute.label}
        </button>
      )}

      {choose && (
        <button type="button" className="ll-btn is-primary st-choose" onClick={choose.onChoose}>
          {choose.label}
        </button>
      )}

      <div className="r3d-card-links">
        {links.map((link) => (
          <a
            key={link.href}
            href={link.href}
            aria-label={link.label}
            target="_blank"
            rel="noopener noreferrer"
            className="r3d-card-link"
          >
            {link.text}
            <Icon name="arrow" width={16} height={16} />
          </a>
        ))}
      </div>

      <p className="r3d-card-note">
        {format(hours ? m.dining.noteHours : m.dining.note, { source: m.dining.source[dining.source] })}
      </p>
    </section>
  );
}
