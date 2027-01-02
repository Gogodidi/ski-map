import { APPS, TEXT, appLink, codeFrom, dates, length } from './text.js';

const lang = (navigator.languages ?? []).map((l) => l.slice(0, 2).toLowerCase()).find((l) => TEXT[l]) ?? 'en';
const t = TEXT[lang];
document.documentElement.lang = lang === 'zh' ? 'zh-Hant' : lang;
const card = document.getElementById('card');

/** Text always goes in as text: trip names are written by other people. */
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
};

function show(code, invite, resorts) {
  const ua = navigator.userAgent;
  const android = /Android/.test(ua);
  const apple = /iPhone|iPad|Macintosh/.test(ua);
  const trip = invite.trip;
  const place = trip && resorts[trip.resort]?.[lang];
  const copy = el('button', { type: 'button', textContent: t.copy });
  copy.onclick = async () => {
    await navigator.clipboard.writeText(code);
    copy.textContent = t.copied;
  };
  card.replaceChildren(
    ...[
      el('p', { className: 'muted', textContent: trip || invite.unknown ? t.invited : t.team }),
      invite.problem && el('h1', { textContent: invite.problem }),
      invite.problem && el('p', { className: 'when', textContent: invite.body }),
      trip && el('h1', { textContent: invite.name }),
      place && place !== invite.name && el('p', { className: 'where', textContent: place }),
      trip && el('p', { className: 'when', textContent: `${dates(trip, lang)} · ${t.days(length(trip))}` }),
      invite.members > 0 && el('p', { className: 'muted', textContent: t.people(invite.members) }),
      el('a', { className: 'button', href: appLink(code, ua), textContent: t.open }),
      el('p', { className: 'fine', textContent: trip || invite.unknown ? t.privacy : t.teamPrivacy }),
      el(
        'section', {},
        el('h2', { textContent: t.get }),
        el('p', { className: 'muted', textContent: t.getBody }),
        !apple && el('a', { className: 'button second', href: APPS.android, textContent: t.android }),
        !android && APPS.iphone && el('a', { className: 'button second', href: APPS.iphone, textContent: t.iphone }),
        !android && !APPS.iphone && el('p', { className: 'fine', textContent: t.iphoneSoon }),
      ),
      el(
        'section', {},
        el('p', { className: 'muted', textContent: t.code }),
        el('div', { className: 'code' }, el('b', { textContent: code }), navigator.clipboard && copy),
      ),
    ].filter(Boolean),
  );
}

const message = (title, body) => card.replaceChildren(el('h1', { textContent: title }), el('p', { className: 'when', textContent: body }));

async function load() {
  const code = codeFrom(location.hash);
  if (!code) return message(t.broken, t.brokenBody);
  const names = fetch('join/resorts.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  let res;
  try {
    res = await fetch(`invite/${code}`);
  } catch {
    // Handled below like any other failure.
  }
  if (res?.ok) return show(code, await res.json(), await names);
  if (res?.status === 404) return message(t.gone, t.goneBody);
  const slow = res?.status === 429;
  return show(code, { unknown: true, problem: slow ? t.slow : t.offline, body: slow ? t.slowBody : t.offlineBody }, {});
}
addEventListener('hashchange', load);
load();
