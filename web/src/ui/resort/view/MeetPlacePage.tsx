import { useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import { useFormat } from '../../i18n.tsx';
import type { Resort3dMessages, SupportedLocale } from '../../locales.ts';
import type { MeetPlace } from '../../../planner/meetups.ts';
import { spacedLiftName } from './ResortPanels.tsx';
import { searchable } from './StayPanel.tsx';

const LIST_LIMIT = 60;

/** "Transarc, top station": enough to find it, also for someone who reads it in a notification. */
export function meetPlaceName(
  place: MeetPlace,
  m: Resort3dMessages,
  locale: SupportedLocale,
  format: (template: string, values: Record<string, string | number>) => string,
): string {
  if (place.kind === 'place') return place.name;
  return format(m.meet[place.kind], { lift: spacedLiftName(place.name, locale) }).trim();
}

/** Where to meet: anywhere on the map, or a lift station or building by name. */
export function MeetPlacePage({
  m,
  locale,
  places,
  onPick,
  onPickOnMap,
}: {
  m: Resort3dMessages;
  locale: SupportedLocale;
  places: readonly MeetPlace[];
  onPick: (place: MeetPlace, name: string) => void;
  onPickOnMap: () => void;
}) {
  const format = useFormat();
  const [query, setQuery] = useState('');
  const named = useMemo(
    () =>
      places.map((place) => {
        const name = meetPlaceName(place, m, locale, format);
        return { place, name, key: searchable(`${name}${place.name}`) };
      }),
    [places, m, locale, format],
  );
  const found = useMemo(() => {
    const words = query.split(/\s+/).map(searchable).filter(Boolean);
    return named.filter(({ key }) => words.every((word) => key.includes(word)));
  }, [named, query]);

  return (
    <div className="md-groups st-page">
      <p className="st-intro">{m.meet.intro}</p>
      <button type="button" className="ll-btn is-primary st-map-btn" onClick={onPickOnMap}>
        <MapPin size={20} aria-hidden />
        {m.meet.pickOnMap}
      </button>
      <input
        type="search"
        className="r3d-search-input"
        placeholder={m.meet.search}
        aria-label={m.meet.search}
        value={query}
        enterKeyHint="search"
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
      <p role="status" className="md-group-title st-count">
        {found.length === 0
          ? m.meet.none
          : found.length > LIST_LIMIT
            ? format(m.meet.countMore, { count: found.length, shown: LIST_LIMIT })
            : format(m.meet.count, { count: found.length })}
      </p>
      {found.length > 0 && (
        <div className="md-group">
          {found.slice(0, LIST_LIMIT).map(({ place, name }) => (
            <button key={place.id} type="button" className="md-row" onClick={() => onPick(place, name)}>
              <span className="st-name">{name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
