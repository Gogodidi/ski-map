/**
 * Which lifts and runs of Les Arcs and La Plagne are open, as their own websites say right now.
 * One copy for all phones, so the two websites get at most one request each per CACHE_MS and instance.
 */
const CACHE_MS = 5 * 60 * 1000;
/** After a failed request, wait this long before the next one. */
const RETRY_MS = 60 * 1000;
const TIMEOUT_MS = 8000;
const MAX_BYTES = 4 * 1024 * 1024;
const TIME_ZONE = 'Europe/Paris';

const LES_ARCS = 'https://www.lesarcs.com/en/practical-guide-les-arcs/ski-resorts-and-ski-lifts';
const LA_PLAGNE = 'https://ouvertures.la-plagne.com';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (text) =>
  text
    .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) => {
      const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : 0;
      if (code) return code <= 0x10ffff ? String.fromCodePoint(code) : '';
      return ENTITIES[name] ?? all;
    })
    .replace(/\s+/g, ' ')
    .trim();

/** "9:05" as minutes after midnight, or null. */
function minutes(text) {
  const [, h, m] = /^(\d{1,2}):(\d{2})$/.exec(text ?? '') ?? [];
  return h === undefined ? null : Number(h) * 60 + Number(m);
}
const clockText = (value) =>
  value === null ? null : `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;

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
      items.push(item(isLift ? 'lift' : 'run', name, String(x.trailLevel ?? '').toLowerCase(), status, from, to));
    }
  }
  return items;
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

const SOURCES = [
  {
    id: 'les-arcs',
    name: 'Les Arcs',
    url: LES_ARCS,
    async read(fetcher, now) {
      const { text } = await download(fetcher, LES_ARCS);
      return { items: parseLesArcs(text, now), at: now };
    },
  },
  {
    id: 'la-plagne',
    name: 'La Plagne',
    url: 'https://en.la-plagne.com/discover/ski-area/piste-map',
    async read(fetcher, now) {
      const [statics, dynamics] = await Promise.all([
        download(fetcher, `${LA_PLAGNE}/datas_statics.json`),
        download(fetcher, `${LA_PLAGNE}/datas_dynamics.json`),
      ]);
      // The file is rewritten all the time. When that stops, its age is what counts.
      const at = Math.min(now, dynamics.changed ?? now);
      return { items: parseLaPlagne(JSON.parse(statics.text), JSON.parse(dynamics.text), now), at };
    },
  },
];

export function createConditions({ clock = Date.now, fetcher = fetch, log = () => {} } = {}) {
  const kept = new Map(SOURCES.map((s) => [s.id, { items: [], at: null, nextTry: 0, job: null }]));

  const refresh = (source) => {
    const state = kept.get(source.id);
    const now = clock();
    if (now < state.nextTry) return state.job;
    state.nextTry = now + CACHE_MS;
    state.job = source
      .read(fetcher, now)
      .then(({ items, at }) => {
        // A page that was rebuilt reads as empty: that is a failure, not a resort without runs
        if (items.length < 20) throw new Error(`only ${items.length} entries`);
        Object.assign(state, { items, at });
      })
      .catch((e) => {
        state.nextTry = now + RETRY_MS;
        log(`conditions: ${source.id}: ${e?.name} ${e?.message}`);
      })
      .finally(() => {
        state.job = null;
      });
    return state.job;
  };

  /** The last good answer with its own time; the app decides when that is too old to show. */
  return async () => {
    await Promise.all(SOURCES.map(refresh));
    return {
      now: clock(),
      sources: SOURCES.map(({ id, name, url }) => {
        const { items, at } = kept.get(id);
        return { id, name, url, at, items };
      }),
    };
  };
}
