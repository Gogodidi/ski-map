import { useEffect, useMemo, useState } from 'react';
import { House, MapPin } from 'lucide-react';
import { useFormat } from '../../i18n.tsx';
import type { Resort3dMessages, SupportedLocale } from '../../locales.ts';
import {
  isStayFromApp,
  readMyStay,
  readSavedStay,
  readSharedStays,
  STAY_NAME_MAX,
  subscribeMyStay,
  type SharedStay,
  type Stay,
} from '../../../planner/myStay.ts';
import { poiTitle, spacedLiftName } from './ResortPanels.tsx';
import type { CatalogEntry, ResortPoi } from './resortViewTypes.ts';

const LIST_LIMIT = 60;
const LIFT_NEARBY_M = 3000;

export interface StayState {
  stay: Stay | null;
  /** The one saved on this phone, which a ski trip can stand in for. */
  own: Stay | null;
  friends: SharedStay[];
  fromApp: boolean;
}

/** Follows the stay of this resort, whether the map, the route planner or the app changes it. */
export function useMyStay(resortId: string): StayState {
  const read = (): StayState => ({
    stay: readMyStay(resortId),
    own: readSavedStay(resortId),
    friends: readSharedStays(resortId).filter((s) => !s.mine),
    fromApp: isStayFromApp(resortId),
  });
  const [state, setState] = useState(read);
  useEffect(() => {
    setState(read());
    return subscribeMyStay(() => setState(read()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resortId]);
  return state;
}

/** Where a lift starts is what counts for a stay. Someone on skis also gets to a place at its top. */
export function nearestLiftTo(
  place: { lat: number; lon: number },
  entries: readonly CatalogEntry[],
  withTop = false,
): { name: string; metres: number } | null {
  let best: { name: string; metres: number } | null = null;
  const cosLat = Math.cos((place.lat * Math.PI) / 180);
  for (const entry of entries) {
    if (entry.kind !== 'lift' || !entry.name) continue;
    const metres = Math.min(
      ...(withTop ? [entry.start, entry.end] : [entry.start]).map((station) =>
        Math.hypot((place.lat - station.lat) * 110950, (place.lon - station.lon) * 111320 * cosLat),
      ),
    );
    if (!best || metres < best.metres) best = { name: entry.name, metres };
  }
  return best && best.metres <= LIFT_NEARBY_M ? best : null;
}

/** "ヤマ" typed half width, or "Hotel" in capitals, still finds the place. */
export const searchable = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[\s・\-'’.]/g, '');

export function searchLodging(list: readonly ResortPoi[], query: string): ResortPoi[] {
  const words = query.split(/\s+/).map(searchable).filter(Boolean);
  return list.filter((poi) => {
    const names = Object.values(poi.name ?? {}).filter(Boolean).map((n) => searchable(n as string));
    return names.length > 0 && words.every((word) => names.some((name) => name.includes(word)));
  });
}

export const roundMetres = (metres: number) =>
  metres < 1000 ? Math.max(50, Math.round(metres / 50) * 50) : Math.round(metres / 100) * 100;

export function StayPage({
  m,
  locale,
  state,
  picking,
  lodging,
  entries,
  onShow,
  onPick,
  onPickOnMap,
  onRemove,
}: {
  m: Resort3dMessages;
  locale: SupportedLocale;
  state: StayState;
  /** The app asked for a place: the saved stay stays out of it. */
  picking: boolean;
  lodging: readonly ResortPoi[];
  entries: readonly CatalogEntry[];
  onShow: (stay: Stay) => void;
  onPick: (poi: ResortPoi) => void;
  onPickOnMap: () => void;
  onRemove: () => void;
}) {
  const format = useFormat();
  const [query, setQuery] = useState('');
  const ranked = useMemo(
    () =>
      lodging
        .map((poi) => ({ poi, lift: nearestLiftTo(poi, entries) }))
        .sort((a, b) => (a.lift?.metres ?? Infinity) - (b.lift?.metres ?? Infinity)),
    [lodging, entries],
  );
  const found = useMemo(() => {
    const hits = new Set(searchLodging(lodging, query));
    return ranked.filter(({ poi }) => hits.has(poi));
  }, [ranked, lodging, query]);
  const { stay, fromApp } = state;
  const liftText = (lift: { name: string; metres: number } | null) =>
    lift ? format(m.stay.toLift, { lift: spacedLiftName(lift.name, locale), metres: roundMetres(lift.metres).toLocaleString(locale) }) : null;

  return (
    <div className="md-groups st-page">
      {stay && !picking ? (
        <div className="st-current">
          <House size={22} aria-hidden />
          <div className="st-current-text">
            <b>{stay.name}</b>
            <span>{fromApp ? m.stay.fromTrip : liftText(nearestLiftTo(stay, entries)) ?? m.stay.title}</span>
          </div>
          <button type="button" className="md-text-btn" onClick={() => onShow(stay)}>
            {m.stay.show}
          </button>
          {!fromApp && (
            <button type="button" className="md-text-btn" onClick={onRemove}>
              {m.stay.remove}
            </button>
          )}
        </div>
      ) : (
        <p className="st-intro">{m.stay.intro}</p>
      )}
      {(picking || !fromApp) && (
        <>
          <button type="button" className="ll-btn is-primary st-map-btn" onClick={onPickOnMap}>
            <MapPin size={20} aria-hidden />
            {m.stay.pickOnMap}
          </button>
          <input
            type="search"
            className="r3d-search-input"
            placeholder={m.stay.search}
            aria-label={m.stay.search}
            value={query}
            enterKeyHint="search"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
          />
          <p role="status" className="md-group-title st-count">
            {found.length === 0
              ? m.stay.none
              : format(found.length > LIST_LIMIT ? m.stay.countMore : m.stay.count, {
                  count: found.length,
                  shown: LIST_LIMIT,
                })}
          </p>
          {found.length > 0 && (
            <div className="md-group">
              {found.slice(0, LIST_LIMIT).map(({ poi, lift }) => (
                <button key={poi.id} type="button" className="md-row st-row" onClick={() => onPick(poi)}>
                  <span className="st-name">{poiTitle(poi, locale)}</span>
                  {lift && <span className="st-lift">{liftText(lift)}</span>}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Sits at the top of the map, where the keyboard never covers the name field. */
export function GroundPickCard({
  m,
  place,
  name,
  text = m.stay,
  onName,
  onSave,
  onCancel,
}: {
  m: Resort3dMessages;
  place: { lat: number; lon: number } | null;
  name: string;
  text?: Pick<Resort3dMessages['stay'], 'pickOnMap' | 'tapHint' | 'moveHint' | 'namePlaceholder' | 'save'>;
  onName: (name: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <form
      className="r3d-floating-card st-pick"
      aria-label={text.pickOnMap}
      onSubmit={(e) => {
        e.preventDefault();
        if (place) onSave();
      }}
    >
      <p role="status" className="st-pick-hint">
        {place ? text.moveHint : text.tapHint}
      </p>
      {place && (
        <input
          type="text"
          className="r3d-search-input"
          maxLength={STAY_NAME_MAX}
          placeholder={text.namePlaceholder}
          aria-label={text.namePlaceholder}
          value={name}
          enterKeyHint="done"
          onChange={(e) => onName(e.target.value)}
        />
      )}
      <div className="st-actions">
        <button type="button" className="ll-btn" onClick={onCancel}>
          {m.stay.cancel}
        </button>
        {place && (
          <button type="submit" className="ll-btn is-primary">
            {text.save}
          </button>
        )}
      </div>
    </form>
  );
}
