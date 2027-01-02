import { APPS, TEXT, appLink, codeFrom, device, dates, length } from './text.js';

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

/** In a new tab, so that the invitation is still here after installing. */
const getButton = (phone, label) => el('a', { className: 'button second', href: APPS[phone], target: '_blank', rel: 'noopener', textContent: label });

function show(code, invite, resorts) {
  const on = device(navigator);
  const trip = invite.trip;
  const plainTeam = !trip && !invite.unknown;
  const place = trip && resorts[trip.resort]?.[lang];
  const copy = el('button', { type: 'button', textContent: t.copy });
  copy.onclick = async () => {
    await navigator.clipboard.writeText(code);
    copy.textContent = t.copied;
  };

  const open = on !== 'computer' && el('a', { className: 'button', href: appLink(code, navigator.userAgent, location.origin + location.pathname), textContent: t.open });
  // Android has just said that the app is not there.
  const missing = on === 'android' && new URLSearchParams(location.search).has('get');
  const title = el('h2', { textContent: missing ? t.getFirst : t.get });
  const get = el(
    'section', {},
    title,
    on === 'computer' && el('p', { className: 'muted', textContent: t.getBody }),
    on !== 'iphone' && getButton('android', t.android),
    on !== 'android' && getButton('iphone', t.iphone),
    on !== 'computer' && el('ol', {}, ...[on === 'iphone' ? t.s1i : t.s1, t.back, t.tap].map((textContent) => el('li', { textContent }))),
  );
  if (open && on === 'iphone') {
    // An iPhone does not tell whether the app is there. This page also stays in front while Safari asks whether to open it.
    open.onclick = () => setTimeout(() => {
      if (document.hidden) return;
      title.textContent = t.noApp;
      get.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 2000);
  }

  card.replaceChildren(
    ...[
      el('p', { className: 'muted', textContent: plainTeam ? t.team : t.invited }),
      invite.problem && el('h1', { textContent: invite.problem }),
      invite.problem && el('p', { className: 'when', textContent: invite.body }),
      trip && el('h1', { textContent: invite.name }),
      place && place !== invite.name && el('p', { className: 'where', textContent: place }),
      trip && el('p', { className: 'when', textContent: `${dates(trip, lang)} · ${t.days(length(trip))}` }),
      invite.members > 0 && el('p', { className: 'muted', textContent: t.people(invite.members) }),
      missing && get,
      open || el('p', { className: 'note', textContent: t.computer }),
      el('p', { className: 'fine', textContent: plainTeam ? t.teamPrivacy : t.privacy }),
      !missing && get,
      !plainTeam && !missing && on !== 'computer' && el(
        'section', {},
        el('h2', { textContent: t.old }),
        el('p', { className: 'muted', textContent: t.oldBody }),
        getButton(on, t.update),
      ),
      el(
        'section', {},
        el('p', { className: 'muted', textContent: plainTeam ? t.teamCode(t.teamTab[on]) : t.code }),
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
