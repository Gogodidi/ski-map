import { createMap } from './map.js';
import { describe, pickMap, readWatch } from './status.js';
import { lang, t } from './text.js';

const POLL_MS = 30_000;
// The key stays behind the # of the address: browsers never send that part to any server.
const key = /^#([A-Za-z0-9_-]{22})$/.exec(location.hash)?.[1];
addEventListener('hashchange', () => location.reload());

const $ = (id) => document.getElementById(id);
const sheet = $('sheet');
const locale = { zh: 'zh-TW', ja: 'ja-JP', en: 'en-GB', fr: 'fr-FR' }[lang];
document.documentElement.lang = locale;
document.title = `${t.title} · Gogo Ski Map`;

let watch = null;
let answered = false;
let offset = 0; // The service's clock minus this device's.
let readAt = 0;
let failing = false;
let maps = null;
let shown = null; // { id, data } of the map on screen
let patrol = []; // Ski patrol numbers where the skier is
let lastHtml = '';

const map = createMap($('map'), { dark: () => matchMedia('(prefers-color-scheme: dark)').matches, lang, onMove: () => {} });
for (const [id, label, act] of [['in', t.zoomIn, () => map.zoom(1.6)], ['out', t.zoomOut, () => map.zoom(1 / 1.6)], ['centre', t.recentre, map.centre]]) {
  $(id).setAttribute('aria-label', label);
  $(id).addEventListener('click', act);
}

const esc = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const span = (ms) => {
  const minutes = Math.floor(Math.abs(ms) / 60_000);
  return minutes < 60 ? t.min(Math.max(1, minutes)) : t.hour(Math.floor(minutes / 60), minutes % 60);
};
const ago = (ms) => (ms < 60_000 ? t.now : t.ago(span(ms)));
const clock = (at, timeZone) => {
  const day = (ms) => new Intl.DateTimeFormat('en-CA', { dateStyle: 'short', ...(timeZone && { timeZone }) }).format(ms);
  const date = day(at) === day(Date.now() + offset) ? {} : { month: 'numeric', day: 'numeric' };
  return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...date, ...(timeZone && { timeZone }) }).format(at);
};
/** The time where the skier is, and the reader's own when that differs. */
const bothClocks = (at) => {
  const [theirs, mine] = [clock(at, watch.tz || undefined), clock(at)];
  return theirs === mine ? { main: theirs, other: '' } : { main: theirs, mine, other: `${t.theirTime} · ${t.yourTime(mine)}` };
};

/** AbortSignal.timeout would be shorter, but iOS 15 does not have it. */
async function get(url, options) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 20_000);
  try {
    const res = await fetch(url, { ...options, signal: abort.signal });
    return { res, body: await res.json() };
  } finally {
    clearTimeout(timer);
  }
}

async function getFile(name) {
  const { res, body } = await get(`family/maps/${name}`);
  if (!res.ok) throw new Error(String(res.status));
  return body;
}

let loadingMap = false;
async function loadMap(position) {
  if (loadingMap) return;
  loadingMap = true;
  try {
    maps ??= await getFile('index.json');
    const found = pickMap(maps, position);
    // Phone numbers do not wait for the map.
    patrol = found?.patrol ?? [];
    render();
    if ((found?.id ?? null) === (shown?.id ?? null)) return;
    shown = null;
    map.setMap(null, null);
    if (!found) return;
    const data = await getFile(`${found.id}.json`);
    shown = { id: found.id, data };
    map.setMap(data, null);
    const image = new Image();
    image.src = `family/maps/${found.id}.png`;
    image.onload = () => shown?.id === found.id && map.setMap(data, image);
  } catch {
    // The position still shows, on a plain background. Tried again with the next answer.
  } finally {
    loadingMap = false;
  }
  render();
}

function place(position) {
  if (!shown) return '';
  const { place: village, line } = describe(shown.data, position);
  return [village && t.near(village[lang] ?? village.name), line?.n].filter(Boolean).join(' · ');
}

function render() {
  const now = Date.now() + offset;
  const s = readWatch(watch, now, readAt);
  const name = esc(watch?.name ?? '');
  const spot = s.age == null ? null : watch.location;
  document.body.classList.toggle('no-map', !spot);
  $('tools').hidden = !spot;
  const parts = [];
  if (!key) parts.push(`<h1>${t.noneTitle}</h1><p class="where">${t.brokenBody}</p>`);
  else if (!answered) parts.push(failing ? `<h1>${t.title}</h1><p class="where">${t.unreachable}</p>` : `<p class="muted">${t.loading}…</p>`);
  else if (s.kind === 'none') parts.push(`<h1>${t.noneTitle}</h1><p class="where">${t.noneBody}</p>`);
  else if (s.kind === 'ended') parts.push(`<h1>${t.endedTitle}</h1><p class="where">${t.endedBody}</p>`);
  else if (s.kind === 'safe') {
    parts.push(`<h1 class="good">${t.safeTitle(name)}</h1><p class="where">${t.safeBody(clock(watch.endedAt))}</p>`);
  } else {
    const urgent = s.kind === 'sos' || s.kind === 'overdue';
    parts.push(`<h1${urgent ? ' class="bad"' : ''}>${t[`${s.kind}Title`](name)}</h1>`);
    const where = spot && place(spot);
    if (where) parts.push(`<p class="where">${esc(where)}</p>`);
    if (s.kind === 'unsure') parts.push(`<div class="box"><p>${t.unsureBody(name)}</p></div>`);
    if (!s.current) parts.push(`<div class="box"><strong>${t.offline(clock(readAt))}</strong></div>`);
    if (urgent) {
      const help = !spot ? t.helpNoFix(name) : patrol.length ? t.helpBody(name) : t.helpNoPatrol(name);
      parts.push(`<div class="box bad"><p>${help}</p>`);
      if (patrol.length) {
        parts.push(`<div class="calls">${patrol.map((p) => `<a href="tel:${esc(p.phone)}"><b>${esc(p.phone)}</b><span>${t.patrol} · ${esc(p.label)}</span></a>`).join('')}</div>`);
      }
      parts.push('</div>');
    } else if (s.kind === 'late') {
      parts.push(`<div class="box"><p>${t.lateBody(clock(watch.dueAt + watch.graceMin * 60_000, watch.tz || undefined))}</p></div>`);
    }
    if (s.fix === 'none') parts.push(`<div class="box"><strong>${t.noFix}</strong><p>${t.noFixBody}</p></div>`);
    if (s.fix === 'stale') {
      parts.push(`<div class="box"><strong>${t.staleTitle(ago(s.age))}</strong>${s.current ? `<p>${s.inTouch ? t.staleGps : t.staleBody}</p>` : ''}</div>`);
    }
    if (s.fix === 'aging') parts.push(`<div class="box"><strong>${t.agingTitle(ago(s.age))}</strong></div>`);

    const due = bothClocks(watch.dueAt);
    const at = spot && bothClocks(spot.at);
    parts.push('<dl class="stats">');
    if (spot) parts.push(`<div><dt>${t.position}</dt><dd${s.fix === 'fresh' ? '' : ' class="warn"'}>${ago(s.age)}<small>${at.other ? `${t.theirTime} ${at.main}<br>${t.yourTime(at.mine)}` : at.main}</small></dd></div>`);
    parts.push(`<div><dt>${t.due}</dt><dd${urgent && s.late > 0 ? ' class="bad"' : ''}>${due.main}<small>${due.other && `${due.other}<br>`}${s.late > 0 ? t.lateBy(span(s.late)) : t.left(span(s.late))}</small></dd></div></dl>`);

    const extra = [];
    if (watch.note) extra.push(`<div><span>${t.note}</span> ${esc(watch.note)}</div>`);
    if (watch.battery !== null) extra.push(`<div><span>${t.battery}</span> ${watch.battery}%</div>`);
    if (spot) {
      const coords = `${spot.lat.toFixed(5)}, ${spot.lon.toFixed(5)}`;
      if (spot.ele !== null) extra.push(`<div><span>${t.elevation}</span> ${Math.round(spot.ele)} m</div>`);
      extra.push(`<div><span>${t.coords}</span> ${coords}${spot.accuracy === null ? '' : ` (±${Math.round(spot.accuracy)} m)`}</div>`);
      parts.push(`<div class="extra">${extra.join('')}</div>`);
      const q = coords.replace(' ', '');
      parts.push(
        `<div class="links"><button type="button" id="copy" data-coords="${coords}">${t.copy}</button>` +
          `<a href="https://www.google.com/maps/search/?api=1&amp;query=${q}" target="_blank" rel="noopener noreferrer">${t.google}</a>` +
          `<a href="https://maps.apple.com/?q=${q}" target="_blank" rel="noopener noreferrer">${t.apple}</a></div>`,
      );
    } else if (extra.length) parts.push(`<div class="extra">${extra.join('')}</div>`);
    parts.push(`<p class="fine">${t.privacy}${shown ? ` ${t.map} <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>` : ''}</p>`);
  }
  const html = parts.join('');
  // Only when something changed: screen readers read every change out.
  if (html !== lastHtml) {
    lastHtml = html;
    sheet.innerHTML = html;
  }
  map.setSpot(spot && { ...spot, fix: s.fix, label: s.fix === 'fresh' ? watch.name : `${watch.name} · ${clock(spot.at, watch.tz || undefined)}` });
}

sheet.addEventListener('click', async (e) => {
  const button = e.target.closest('#copy');
  if (!button) return;
  try {
    await navigator.clipboard.writeText(button.dataset.coords);
    button.textContent = t.copied;
    setTimeout(() => (button.textContent = t.copy), 2000);
  } catch {
    // The coordinates are on the page to select by hand.
  }
});

let timer;
async function refresh() {
  clearTimeout(timer);
  if (!key) return render();
  let ended = false;
  try {
    const sent = Date.now();
    const { res, body } = await get('watch', { headers: { Authorization: `Bearer ${key}` }, cache: 'no-store' });
    if (res.ok) {
      // Halfway through the call is when the service looked at its clock.
      offset = body.now - (sent + Date.now()) / 2;
      watch = body;
      ended = body.status === 'ended';
    } else if (res.status === 404 && body.error === 'no_watch') watch = null;
    else throw new Error(String(res.status));
    answered = true;
    failing = false;
    readAt = Date.now() + offset;
  } catch {
    failing = true;
  }
  render();
  clearTimeout(timer);
  if (!ended && !document.hidden) timer = setTimeout(refresh, failing ? 10_000 : POLL_MS);
  if (watch?.location) loadMap(watch.location);
}
document.addEventListener('visibilitychange', () => (document.hidden ? clearTimeout(timer) : refresh()));
addEventListener('online', refresh);
// Ages keep counting also while nothing new arrives.
setInterval(render, 10_000);
render();
refresh();
