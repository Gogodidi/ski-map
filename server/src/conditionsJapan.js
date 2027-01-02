/**
 * Which lifts and runs of the Japanese resorts are open, and how the snow is, as their own websites say.
 * Every resort words and lays out its page its own way, so each one is a short description in SITES,
 * read by the same few rules. What a page leaves out, or words in a way we don't know, stays unknown.
 */
import { clockText, decode, minutes } from './conditionsText.js';
import { SITES } from './conditionsJapanSites.js';

const HOUR_MS = 3600_000;
const DAY_MS = 24 * HOUR_MS;
/** Japan has no summer time. */
const AHEAD_MS = 9 * HOUR_MS;
/** Full-width digits, colons and brackets become plain ones. */
const plain = (html) => decode(html.normalize('NFKC'));
const withoutTags = (html) => plain(html.replace(/<[^>]*>/g, ' '));
const withoutCode = (html) =>
  html.replace(/<!--.*?-->/gs, '').replace(/<(script|style|svg|noscript|head)\b.*?<\/\1>/gs, '');

const minuteInJapan = (now) => Math.floor(((now + AHEAD_MS) % DAY_MS) / 60_000);
const dayInJapan = (ms) => Math.floor((ms + AHEAD_MS) / DAY_MS);

/** The order matters: 一部営業中 is not simply 営業中. */
const WORDS = [
  ['soon', /^operation_temporarily_suspended$/],
  ['closed', /営業終了|営業時間外|営業期間外|運休|閉鎖|クローズ|準備中|clos|suspended|stop|preparation|coming.?soon|^cls$|^[×✕✖x]$|^end$/],
  ['part', /一部|部分|partial/],
  ['soon', /見合わせ|見合せ|待機|運行待ち|運行予定|営業予定|hold|standby|stand by|pending/],
  ['open', /運行中|営業中|通常営業|滑走可|減速運転|圧雪|オープン|^open|operating|^operation(_slowed)?$|is-running|^[○◯〇●]$/],
];

export function readState(text, own = {}) {
  const word = text.trim().toLowerCase();
  return own[word] ?? WORDS.find(([, pattern]) => pattern.test(word))?.[0] ?? 'unknown';
}

/** "8:30〜16:30" somewhere in a line. */
export function readHours(text) {
  const [, from, to] = /(\d{1,2}:\d{2})\D{0,3}[~〜～\-－–ー](?:\D{0,3})(\d{1,2}:\d{2})/.exec(text) ?? [];
  return from ? [minutes(from), minutes(to)] : [null, null];
}

const FIRST_LIFT = 9 * 60;
const EARLIEST = 6 * 60;
/** Without hours of its own, nothing counts as open outside these: many pages keep the day's marks all night. */
const DAY = [7 * 60, 17 * 60];

/**
 * What a mark on the page means at this minute.
 * `dated` is true when the page says that it is about today, false when it says another day, null when it says nothing.
 */
export function stateNow(state, from, to, time, dated) {
  if (dated === false || (dated === null && time < EARLIEST)) return 'unknown';
  if (state === 'closed') {
    // Before the first lift every page shows closed, which says nothing about today
    return time < (from ?? FIRST_LIFT) ? 'unknown' : 'closed';
  }
  if (state === 'unknown') return 'unknown';
  if (from !== null && to !== null && from < to) {
    if (time >= to) return 'closed';
    return time < from ? 'soon' : state;
  }
  if (time >= DAY[1]) return 'unknown';
  return time < DAY[0] ? (dated ? 'soon' : 'unknown') : state;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A time on the page as ms. Pages without a year mean the one that lies closest. */
export function readTime(text, pattern, now) {
  const found = pattern?.exec(text)?.groups;
  if (!found) return null;
  const { y, m, d, h = 0, min = 0, pm } = found;
  const month = MONTHS.indexOf(m) + 1 || Number(m);
  const at = (year) =>
    Date.UTC(year, month - 1, Number(d), Number(h) + (/^p/i.test(pm ?? '') && Number(h) < 12 ? 12 : 0), Number(min)) - AHEAD_MS;
  if (y) return at(Number(y));
  const year = new Date(now + AHEAD_MS).getUTCFullYear();
  return [year - 1, year, year + 1].map(at).sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0];
}

const slice = (html, [start, end] = []) => {
  const from = start ? html.search(start) : 0;
  if (from < 0) return '';
  const rest = html.slice(from);
  const to = end ? rest.slice(1).search(end) : -1;
  return to < 0 ? rest : rest.slice(0, to + 1);
};

/** Rows of every table in the part: the text of each cell, and its opening tag for pages that mark by class. */
function tableRows(html) {
  return [...html.matchAll(/<tr\b[^>]*>(.*?)(?=<\/tr>|<tr\b|$)/gs)].map(([, row]) =>
    [...row.matchAll(/<t[dh]\b([^>]*)>(.*?)(?=<\/t[dh]>|<t[dh]\b|$)/gs)].map(([, tag, body]) => ({ tag, text: withoutTags(body), body })),
  );
}

/** A list is either rows of a table (`cells`: which column is what) or a pattern with named groups. */
function readRows(html, list) {
  const part = slice(html, list.part);
  if (list.read) return list.read(part, { withoutTags });
  if (list.row) {
    return [...part.matchAll(list.row)].map(({ groups }) => ({
      name: withoutTags(groups.name),
      state: withoutTags(groups.state ?? ''),
      hours: withoutTags(groups.hours ?? ''),
      note: withoutTags(groups.note ?? ''),
    }));
  }
  const { name, state, hours, note, count } = list.cells;
  return tableRows(part)
    .filter((cells) => (count ? cells.length === count : cells.length > Math.max(name, state)))
    .map((cells) => ({
      name: cells[name].text,
      state: cells[state].text || cells[state].tag || '',
      hours: cells[hours]?.text ?? '',
      note: cells[note]?.text ?? '',
    }))
    .filter((row) => !/^(リフト名?|コース名?|コース|lift name|corse|course)$/i.test(row.name));
}

export function readItems(html, kind, list, now) {
  const text = withoutTags(html);
  const stated = readTime(text, list.date, now);
  const dated = list.date ? (stated === null ? false : dayInJapan(stated) === dayInJapan(now)) : null;
  const time = minuteInJapan(now);
  const alias = new Map(Object.entries(list.alias ?? {}).map(([theirs, mine]) => [plain(theirs), mine]));
  const items = [];
  const seen = new Set();
  for (const row of readRows(html, list)) {
    const label = row.name.replace(list.strip ?? /^$/, '').trim();
    if (!label || list.skip?.test(row.name)) continue;
    let state = readState(row.state, list.words);
    if (state === 'open' && /(一部|上部|下部|部分).*(滑走不可|除く|クローズ|閉鎖)|一部(滑走|オープン|営業)/.test(`${row.note} ${row.state} ${row.name}`)) state = 'part';
    const [from, to] = readHours(row.hours || row.note);
    // Until the lift starts, the morning's plan says more than "closed"
    if (row.plan && dated && time < (from ?? FIRST_LIFT)) state = from === null ? 'plannedClosed' : 'open';
    const status = state === 'plannedClosed' ? 'closed' : stateNow(state, from, to, time, dated);
    const groomed = list.groomed?.test(row.state) && stated !== null && dated;
    for (const name of [alias.get(label) ?? label].flat()) {
      // Some pages list a lift once for its area and once for the whole resort
      if (seen.has(name) && items.some((i) => i.name === name && i.status === status)) continue;
      seen.add(name);
      items.push({
        kind,
        name,
        status,
        ...(from === null || to === null ? {} : { from: clockText(from), to: clockText(to) }),
        ...(groomed ? { groomedOn: new Date(stated + AHEAD_MS).toISOString().slice(0, 10) } : {}),
      });
    }
  }
  return items;
}

const depth = (text) => {
  const cm = text === undefined ? NaN : Number(text);
  return Number.isInteger(cm) && cm >= 0 && cm < 2000 ? cm : null;
};

export function readSnowOf(html, site, now) {
  const { snow } = site;
  const text = withoutTags(html);
  const places = snow.places
    .map(({ name, at, altitude }) => {
      const found = at.exec(text)?.groups;
      const totalCm = depth(found?.total);
      return { name, ...(altitude ? { altitude } : {}), totalCm, freshCm: depth(found?.fresh ?? snow.fresh?.exec(text)?.groups.fresh) };
    })
    .filter((place) => place.totalCm !== null);
  if (places.length === 0) throw new Error('no snow depth');
  return {
    url: snow.link ?? snow.url,
    at: now,
    statedAt: readTime(text, snow.date, now),
    avalanche: null,
    places,
    webcams: [],
    webcamsUrl: site.webcams ?? null,
  };
}

function source(id, site) {
  const { name, url, lifts, runs, snow } = site;
  return {
    id,
    name,
    url,
    min: 3,
    read(download, now, log) {
      const pages = new Map();
      // One page often has everything: ask for it once
      const page = (address) => {
        if (!pages.has(address)) {
          const get = (at) => download(at).then(({ text }) => withoutCode(text));
          pages.set(
            address,
            get(address).then((html) => {
              if (!site.follow) return html;
              const today = site.follow(html, new Date(now + AHEAD_MS).toISOString().slice(0, 10));
              if (!today) throw new Error('nothing for today');
              return get(today);
            }),
          );
        }
        return pages.get(address);
      };
      const lists = [
        ['lift', lifts],
        ['run', runs],
      ].filter(([, list]) => list);
      return {
        lifts:
          lists.length === 0
            ? null
            : Promise.all(
                lists.map(async ([kind, list]) => {
                  try {
                    const items = readItems(await page(list.url ?? url), kind, list, now);
                    if (items.length === 0) throw new Error('empty');
                    return items;
                  } catch (e) {
                    // The other list can still be right
                    log(`conditions: ${id} ${kind}: ${e?.name} ${e?.message}`);
                    return [];
                  }
                }),
              ).then((found) => ({ items: found.flat(), at: now })),
        snow: snow ? page(snow.url).then((html) => readSnowOf(html, site, now)) : null,
      };
    },
  };
}

export const JAPAN_SOURCES = Object.entries(SITES).map(([id, site]) => source(id, site));

/** Which sites cover which map of the app: the map's own first. */
export const JAPAN_RESORTS = {};
const own = (id, resort) => (resort === SITES[id].resorts[0] ? 0 : 1);
for (const resort of new Set(Object.values(SITES).flatMap((site) => site.resorts))) {
  JAPAN_RESORTS[resort] = Object.keys(SITES)
    .filter((id) => SITES[id].resorts.includes(resort))
    .sort((a, b) => own(a, resort) - own(b, resort));
}
