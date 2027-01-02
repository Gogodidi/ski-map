/**
 * Which lifts and runs are open, and how the snow is, as the resorts' own websites say right now.
 * This file reads Les Arcs and La Plagne; conditionsJapan.js reads the Japanese resorts.
 * One copy for all phones, so each page of a website gets at most one request per CACHE_MS and instance,
 * and only while someone looks at that resort.
 */
import { clockText, decode, minutes } from './conditionsText.js';
import { JAPAN_RESORTS, JAPAN_SOURCES } from './conditionsJapan.js';

const CACHE_MS = 5 * 60 * 1000;
/** After a failed request, wait this long before the next one. */
const RETRY_MS = 60 * 1000;
const TIMEOUT_MS = 8000;
const MAX_BYTES = 4 * 1024 * 1024;
const TIME_ZONE = 'Europe/Paris';

const LES_ARCS = 'https://www.lesarcs.com/en/practical-guide-les-arcs/ski-resorts-and-ski-lifts';
const LES_ARCS_LIVE = 'https://www.lesarcs.com/en/live-les-arcs';
const LA_PLAGNE_WEATHER = 'https://en.la-plagne.com/weather';
const LA_PLAGNE = 'https://ouvertures.la-plagne.com';

function minutesInFrance(now) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
  return minutes(parts);
}

const COLORS = new Set(['green', 'blue', 'red', 'black']);
const item = (kind, name, color, status, from, to) => ({
  kind,
  name,
  ...(COLORS.has(color) ? { color } : {}),
  status,
  ...(from === null || to === null ? {} : { from: clockText(from), to: clockText(to) }),
});

/** Past the last ride of the day. Hours that run past midnight say nothing here. */
const isOver = (from, to, time) => from !== null && to !== null && from < to && time >= to;

/** The page marks each line with its state now, and with whether it is planned to open today. */
export function parseLesArcs(html, now) {
  const time = minutesInFrance(now);
  const items = [];
  for (const [, attrs, body] of html.matchAll(/<li\s+class="LiveSkiLiftItem"([^>]*)>(.*?)<\/li>/gs)) {
    const attr = (name) => new RegExp(`data-${name}="([^"]*)"`).exec(attrs)?.[1] ?? '';
    const type = attr('item-type');
    if (type !== 'lift' && !(type === 'trail' && attr('trail-type') === 'DOWNHILL_SKIING')) continue;
    const name = decode(/LiveSkiLiftItem-name">(.*?)</s.exec(body)?.[1] ?? '');
    if (!name) continue;
    const state = /LiveSkiLiftItem-status"\s+data-status="([^"]*)"/.exec(body)?.[1];
    const message = decode(/LiveSkiLiftItem-message">(.*?)</s.exec(body)?.[1] ?? '');
    const [from = null, to = null] = [...body.matchAll(/<time datetime="([^"]*)"/g)].map((m) => minutes(m[1]));
    const planned = attr('is-open') === 'true';
    let status = 'unknown';
    if (state === 'open') status = /partially/i.test(message) ? 'part' : 'open';
    else if (state === 'forecast' || state === 'delayed') status = 'soon';
    else if (state === 'closed') status = planned && from !== null && time < from ? 'soon' : 'closed';
    // "Forecast" can stay on the page after the day has ended
    if (status === 'soon' && isOver(from, to, time)) status = 'closed';
    items.push(item(type === 'lift' ? 'lift' : 'run', name, attr('trail-color'), status, from, to));
  }
  return items;
}

const PLAGNE_STATES = {
  OPEN: 'open',
  OPEN_DOWNHILL_ONLY: 'open',
  FORECAST: 'soon',
  DELAYED: 'soon',
  CLOSED: 'closed',
  CLOSED_CONTEST: 'closed',
  OPEN_PEDESTRIAN_ONLY: 'closed',
  OUT_OF_PERIOD: 'closed',
};

/** La Plagne does not say before the first hour whether a closed line will open today, so neither do we. */
export function parseLaPlagne(statics, dynamics, now) {
  const time = minutesInFrance(now);
  const live = new Map();
  for (const sector of dynamics.poi) for (const x of [...sector.lifts, ...sector.trails]) live.set(x.id, x);
  const items = [];
  for (const sector of statics.poi) {
    for (const x of [...sector.lifts, ...sector.trails]) {
      const isLift = x.type === 'SKI_LIFT';
      if (!isLift && x.trailType !== 'DOWNHILL_SKIING') continue;
      const name = decode(String(x.name ?? '').replaceAll('.', ''));
      if (!name) continue;
      const live_ = live.get(x.id);
      const [from = null, to = null] = (live_?.openings?.[0] ?? '').split(' - ').map(minutes);
      let status = PLAGNE_STATES[live_?.openingStatus] ?? 'unknown';
      if (live_?.openingStatus === 'CLOSED' && from !== null && time < from) status = 'unknown';
      if (status === 'soon' && isOver(from, to, time)) status = 'closed';
      // Their GROOMED flag stays on for weeks; only the message says on which day. Few runs have one.
      const groomed = /^GROOMED\b.*\b(\d{2})\/(\d{2})\/(?:20)?(\d{2})$/.exec((live_?.message?.en_US ?? '').trim());
      items.push({
        ...item(isLift ? 'lift' : 'run', name, String(x.trailLevel ?? '').toLowerCase(), status, from, to),
        ...(groomed ? { groomedOn: `20${groomed[3]}-${groomed[1]}-${groomed[2]}` } : {}),
      });
    }
  }
  return items;
}

/** Centimetres as a whole number, or null for anything that is not a plausible depth. */
function depth(value) {
  const cm = typeof value === 'number' ? value : Number(/^(\d+)\s*cm$/.exec(value ?? '')?.[1] ?? NaN);
  return Number.isInteger(cm) && cm >= 0 && cm < 2000 ? cm : null;
}

/** A clock time in France as ms. */
function franceTime(year, month, day, hour, minute) {
  const wanted = Date.UTC(year, month - 1, day, hour, minute);
  // France is one hour ahead of UTC in winter and two in summer
  for (const ahead of [1, 2]) {
    const at = wanted - ahead * 3600_000;
    if (minutesInFrance(at) === hour * 60 + minute) return at;
  }
  return null;
}

/**
 * The snow tile of the live page. The page shows when it was updated, but the snow can change after that
 * (on 2 January 2027 fresh snow went from 55 to 35 cm under the same 3h05), so that time only tells the day.
 * What the page leaves out or words in a new way is null, never a guess.
 */
export function parseLesArcsSnow(html, at) {
  const tile = /live_tile--snow"(.*?)<\/ul>/s.exec(html)?.[1];
  if (!tile) throw new Error('no snow tile');
  const values = new Map(
    [...tile.matchAll(/column-label">([^<]*)<\/span>(?:\s*<svg.*?<\/svg>)?\s*<strong[^>]*>(.*?)<\/strong>/gs)].map((m) => [
      decode(m[1]).toLowerCase(),
      decode(m[2]),
    ]),
  );
  const totalCm = depth(values.get('total depth'));
  const avalanche = Number(/^([1-5])\s*\/\s*5$/.exec(values.get('avalanche risk') ?? '')?.[1] ?? 0) || null;
  if (totalCm === null && avalanche === null) throw new Error('empty snow tile');
  const [, day, month, year] = (/^(\d{2})\/(\d{2})\/(\d{2})$/.exec(values.get('last snowfall') ?? '') ?? []).map(Number);
  const updated = /Updated on (\d{2})\/(\d{2})\/(\d{2}) à (\d{1,2})h(\d{2})/.exec(html)?.slice(1).map(Number);
  const webcams = new Map();
  for (const [, path, name] of html.matchAll(/<a href="(\/[a-z]{2}\/(?:web|live)cams\/[\w-]+)" class="slider--webcams-link">(.*?)<\/a>/gs)) {
    webcams.set(path, { name: decode(name.replace(/<[^>]*>/g, ' ')), url: `https://www.lesarcs.com${path}` });
  }
  return {
    url: LES_ARCS_LIVE,
    at,
    statedAt: updated ? franceTime(2000 + updated[2], updated[1], updated[0], updated[3], updated[4]) : null,
    avalanche,
    places: [
      {
        name: decode(/Snow cover in ([^<]*)/.exec(tile)?.[1] ?? 'Les Arcs'),
        totalCm,
        freshCm: depth(values.get('fresh snow depth')),
        ...(year ? { lastSnow: `20${String(year).padStart(2, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` } : {}),
      },
    ],
    webcams: [...webcams.values()].filter((cam) => cam.name),
    webcamsUrl: 'https://www.lesarcs.com/en/livecams-and-webcams',
  };
}

/** The European danger scale in words; a word that is not on it stays unknown. */
const AVALANCHE_LEVELS = { LOW: 1, MODERATE: 2, CONSIDERABLE: 3, HIGH: 4, VERY_HIGH: 5 };

const LA_PLAGNE_SNOW = {
  url: LA_PLAGNE_WEATHER,
  webcams: [],
  webcamsUrl: 'https://en.la-plagne.com/discover/ski-area/webcams',
};
const highestFirst = (places) => places.sort((a, b) => (b.altitude ?? 0) - (a.altitude ?? 0));

/** The weather page has one block for today at each height, with fresh snow, which their data file leaves out. */
export function parseLaPlagneWeather(html, at) {
  const text = decode(html.replace(/<(script|style|svg)\b.*?<\/\1>/gs, '').replace(/<[^>]*>/g, ' '));
  const today =
    /Fresh snow : (.{1,12}?) Depth of snow : (.{1,12}?) Last snowfall : (.{1,12}?) Wind speed : .{0,20}?Avalanche risk at (\d{3,4})m : (.{0,40}?)Last updated: (\d{2})\/(\d{2})\/(\d{4}) (\d{1,2}):(\d{2})/g;
  const places = [];
  const levels = [];
  const stated = [];
  for (const [, fresh, total, last, altitude, risk, ...updated] of text.matchAll(today)) {
    const level = Number(/\(([1-5])\/5\)/.exec(risk)?.[1] ?? 0);
    if (level) levels.push(level);
    const [day, month, year, hour, minute] = updated.map(Number);
    stated.push(franceTime(year, month, day, hour, minute));
    const totalCm = depth(total);
    if (totalCm === null) continue;
    const [, d, m, y] = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(last) ?? [];
    const name = new RegExp(`(Village|Station|LIVE 3000) ${altitude}m`).exec(text)?.[1] ?? 'La Plagne';
    places.push({ name, altitude: Number(altitude), totalCm, freshCm: depth(fresh), ...(y ? { lastSnow: `${y}-${m}-${d}` } : {}) });
  }
  if (places.length === 0) throw new Error('no snow on the weather page');
  return {
    ...LA_PLAGNE_SNOW,
    at,
    // The oldest counts when the heights differ
    statedAt: stated.includes(null) ? null : Math.min(...stated),
    avalanche: levels.length > 0 ? Math.max(...levels) : null,
    places: highestFirst(places),
  };
}

/** For when the weather page can't be read: the same depths and levels, without fresh snow or an update time. */
export function parseLaPlagneSnow(dynamics, at) {
  const weather = new Map((dynamics.weather ?? []).map((w) => [w.id, w]));
  const places = [];
  let avalanche = null;
  for (const x of dynamics.snow) {
    const level = AVALANCHE_LEVELS[x.avalanche] ?? null;
    if (level !== null) avalanche = Math.max(avalanche ?? 0, level);
    const { name, altitude } = weather.get(x.id) ?? {};
    const totalCm = depth(x.snowTotal);
    if (!name || totalCm === null) continue;
    places.push({ name: decode(String(name)), ...(altitude > 0 ? { altitude } : {}), totalCm, freshCm: null });
  }
  if (places.length === 0 && avalanche === null) throw new Error('no snow entries');
  return {
    ...LA_PLAGNE_SNOW,
    at,
    statedAt: null,
    avalanche,
    places: highestFirst(places),
  };
}

async function download(fetcher, url) {
  const res = await fetcher(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'User-Agent': 'lift-status-reader' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new Error('too large');
  const changed = Date.parse(res.headers.get('last-modified') ?? '');
  return { text, changed: Number.isFinite(changed) ? changed : null };
}

/**
 * Each source reads its two parts on their own: a page that changes must not take the other part with it.
 * A part that the website doesn't have is null. `min` is the fewest entries that can be right.
 */
const SOURCES = [
  {
    id: 'les-arcs',
    min: 20,
    name: 'Les Arcs',
    url: LES_ARCS,
    read: (fetcher, now) => ({
      lifts: download(fetcher, LES_ARCS).then(({ text }) => ({ items: parseLesArcs(text, now), at: now })),
      snow: download(fetcher, LES_ARCS_LIVE).then(({ text }) => parseLesArcsSnow(text, now)),
    }),
  },
  {
    id: 'la-plagne',
    min: 20,
    name: 'La Plagne',
    url: 'https://en.la-plagne.com/discover/ski-area/piste-map',
    read(fetcher, now, log) {
      const statics = download(fetcher, `${LA_PLAGNE}/datas_statics.json`);
      const dynamics = download(fetcher, `${LA_PLAGNE}/datas_dynamics.json`).then(({ text, changed }) => ({
        data: JSON.parse(text),
        // The file is rewritten all the time. When that stops, its age is what counts.
        at: Math.min(now, changed ?? now),
      }));
      return {
        lifts: Promise.all([statics, dynamics]).then(([{ text }, { data, at }]) => ({
          items: parseLaPlagne(JSON.parse(text), data, now),
          at,
        })),
        snow: download(fetcher, LA_PLAGNE_WEATHER)
          .then(({ text }) => parseLaPlagneWeather(text, now))
          .catch((e) => {
            log(`conditions: la-plagne weather page: ${e?.name} ${e?.message}`);
            return dynamics.then(({ data, at }) => parseLaPlagneSnow(data, at));
          }),
      };
    },
  },
  ...JAPAN_SOURCES.map((source) => ({
    ...source,
    read: (fetcher, now, log) => source.read((url) => download(fetcher, url), now, log),
  })),
];

/** The maps of the app that have conditions, with the websites that speak for them. */
export const RESORTS = { paradiski: ['les-arcs', 'la-plagne'], ...JAPAN_RESORTS };

export function createConditions({ clock = Date.now, fetcher = fetch, log = () => {} } = {}) {
  const kept = new Map(SOURCES.map((s) => [s.id, { items: [], at: null, snow: null, nextTry: 0, job: null }]));

  const refresh = (source) => {
    const state = kept.get(source.id);
    const now = clock();
    if (now < state.nextTry) return state.job;
    state.nextTry = now + CACHE_MS;
    const failed = (part) => (e) => {
      state.nextTry = now + RETRY_MS;
      log(`conditions: ${source.id} ${part}: ${e?.name} ${e?.message}`);
    };
    const { lifts, snow } = source.read(fetcher, now, log);
    state.job = Promise.all([
      lifts
        ?.then(({ items, at }) => {
          // A page that was rebuilt reads as empty: that is a failure, not a resort without runs
          if (items.length < source.min) throw new Error(`only ${items.length} entries`);
          Object.assign(state, { items, at });
        })
        .catch(failed('lifts')),
      snow
        ?.then((next) => {
          state.snow = next;
        })
        .catch(failed('snow')),
    ]).finally(() => {
      state.job = null;
    });
    return state.job;
  };

  /** The last good answer with its own time; the app decides when that is too old to show. Null for an unknown resort. */
  return async (resortId) => {
    if (!Object.hasOwn(RESORTS, resortId)) return null;
    const sources = RESORTS[resortId].map((id) => SOURCES.find((s) => s.id === id));
    await Promise.all(sources.map(refresh));
    return {
      now: clock(),
      sources: sources.map(({ id, name, url }) => {
        const { items, at, snow } = kept.get(id);
        return { id, name, url, at, items, snow };
      }),
    };
  };
}
