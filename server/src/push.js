import { createPrivateKey, sign } from 'node:crypto';
import { connect } from 'node:http2';
import { RateLimiter, fail } from './common.js';

/**
 * Wakes a phone when something about a meeting point changes or a teammate calls for help, also when the app is closed.
 *   y_<memberId>  kind (fcm or apns), token, lang, tz, at
 * Android gets no content: it is told to ask this service, then writes the notification itself. For a call
 * for help it also gets the member's random id, so that it can say so when this service does not answer.
 * An iPhone shows what Apple delivers, so that holds a name and a time, and never a place.
 * Push is an extra. Without keys, or when Google or Apple fail, the next sync still brings everything.
 */
const ROW = 'y_';
const TIMEOUT_MS = 4000;
const TOKEN_RE = { fcm: /^[A-Za-z0-9_:.-]{20,2048}$/, apns: /^(?:[0-9a-f]{2}){16,200}$/ };
const TEXT = {
  zh: {
    locale: 'zh-TW',
    invite: (who, when) => [`${who} 約你集合`, `${when}。打開 App 看地點，並回覆去或不去。`],
    change: (who, when) => [`${who} 更改了集合`, `${when}。打開 App 看新的時間和地點。`],
    cancel: (who, when) => [`${who} 取消了集合`, `原定 ${when}。`],
    sos: (who, when) => [`${who} 發出 SOS`, `${when}。打開 Ski Map 看位置。先打電話或過去確認，必要時打救援電話。`],
    sosEnd: (who, when) => [`${who} 取消了 SOS`, `${when}。如果不放心，請聯絡對方確認。`],
    yes: (who, when) => [`${who} 會來集合`, when],
    no: (who, when) => [`${who} 不來集合`, when],
  },
  ja: {
    locale: 'ja-JP',
    invite: (who, when) => [`${who}さんから集合のお誘い`, `${when}。アプリで場所を見て、参加するか答えてください。`],
    change: (who, when) => [`${who}さんが集合を変更しました`, `${when}。新しい時間と場所をアプリで確認してください。`],
    cancel: (who, when) => [`${who}さんが集合を取り消しました`, `予定は ${when} でした。`],
    sos: (who, when) => [`${who}さんが SOS を発信`, `${when}。Ski Map で位置を確認し、電話するか向かってください。必要なら救助を呼んでください。`],
    sosEnd: (who, when) => [`${who}さんが SOS を取り消しました`, `${when}。心配なときは本人に連絡してください。`],
    yes: (who, when) => [`${who}さんは集合に来ます`, when],
    no: (who, when) => [`${who}さんは集合に来ません`, when],
  },
  en: {
    locale: 'en-GB',
    invite: (who, when) => [`${who} wants to meet`, `${when}. Open the app to see where, and say if you will come.`],
    change: (who, when) => [`${who} changed a meeting point`, `${when}. Open the app to see the new time and place.`],
    cancel: (who, when) => [`${who} cancelled a meeting point`, `It was planned for ${when}.`],
    sos: (who, when) => [`SOS from ${who}`, `${when}. Open Ski Map to see where. Call or go to them, and call rescue if needed.`],
    sosEnd: (who, when) => [`${who} ended the SOS`, `${when}. If you are not sure, get in touch with them.`],
    yes: (who, when) => [`${who} is coming`, when],
    no: (who, when) => [`${who} can't come`, when],
  },
  fr: {
    locale: 'fr-FR',
    invite: (who, when) => [`${who} propose un rendez-vous`, `${when}. Ouvrez l’app pour voir le lieu et dire si vous venez.`],
    change: (who, when) => [`${who} a modifié un rendez-vous`, `${when}. Ouvrez l’app pour voir la nouvelle heure et le nouveau lieu.`],
    cancel: (who, when) => [`${who} a annulé un rendez-vous`, `Il était prévu le ${when}.`],
    sos: (who, when) => [`SOS de ${who}`, `${when}. Ouvrez Ski Map pour voir le lieu. Appelez ou allez sur place, et prévenez les secours si besoin.`],
    sosEnd: (who, when) => [`${who} a mis fin au SOS`, `${when}. En cas de doute, contactez cette personne.`],
    yes: (who, when) => [`${who} vient au rendez-vous`, when],
    no: (who, when) => [`${who} ne vient pas au rendez-vous`, when],
  },
};

export const isPush = (row) => row.rowKey.startsWith(ROW);

export function wording(event, { who, at, lang, tz }) {
  const words = TEXT[lang] ?? TEXT.en;
  const options = { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz };
  const [title, body] = words[event](who, new Intl.DateTimeFormat(words.locale, options).format(at));
  return { title, body };
}

const base64url = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');

function jwt(header, claims, key) {
  const text = `${base64url(header)}.${base64url(claims)}`;
  const ec = header.alg === 'ES256';
  return `${text}.${sign('sha256', Buffer.from(text), ec ? { key, dsaEncoding: 'ieee-p1363' } : key).toString('base64url')}`;
}

/** A value made by `make` and used again for `ms`. A failure is not kept. */
function reuse(ms, clock, make) {
  let kept = null;
  return () => {
    if (!kept || clock() - kept.at >= ms) {
      const mine = { at: clock(), value: Promise.resolve().then(make) };
      mine.value.catch(() => kept === mine && (kept = null));
      kept = mine;
    }
    return kept.value;
  };
}

const json = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
};

/** Google's service account file, whole or in base64. */
function fcmSender(setting, { clock, fetcher = fetch }) {
  const account = json(setting.trim().startsWith('{') ? setting : Buffer.from(setting, 'base64').toString('utf8'));
  const key = createPrivateKey(account.private_key);
  const access = reuse(50 * 60_000, clock, async () => {
    const iat = Math.floor(clock() / 1000);
    const claims = {
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat,
      exp: iat + 3600,
    };
    const res = await fetcher(claims.aud, {
      method: 'POST',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: jwt({ alg: 'RS256', typ: 'JWT' }, claims, key),
      }),
    });
    if (!res.ok) throw new Error(`google sign-in ${res.status}`);
    return (await res.json()).access_token;
  });
  return async (row, { ttl, data }) => {
    const res = await fetcher(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
      method: 'POST',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { Authorization: `Bearer ${await access()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: { token: row.token, data: { type: 'team_sync', ...data }, android: { priority: 'HIGH', ttl: `${ttl}s` } },
      }),
    });
    if (res.ok) return 'sent';
    const error = json(await res.text()).error;
    const code = error?.details?.find((d) => d.errorCode)?.errorCode ?? error?.status;
    if (res.status === 404 && code === 'UNREGISTERED') return 'gone';
    throw new Error(`fcm ${res.status} ${code ?? ''}`);
  };
}

function apnsSender({ key: pem, keyId, teamId, topic, host = 'https://api.push.apple.com' }, { clock }) {
  const key = createPrivateKey(pem.includes('BEGIN') ? pem.replaceAll('\\n', '\n') : Buffer.from(pem, 'base64').toString('utf8'));
  // Apple wants a new one at most every 20 minutes, and at least every 60.
  const access = reuse(40 * 60_000, clock, () =>
    jwt({ alg: 'ES256', kid: keyId }, { iss: teamId, iat: Math.floor(clock() / 1000) }, key));

  return async (row, { ttl, id, text, event, data }) => {
    const authorization = `bearer ${await access()}`;
    const payload = JSON.stringify({
      aps: { alert: text, sound: 'default', 'content-available': 1, ...(event === 'invite' && { category: 'meetup_invite' }) },
      type: 'team_sync',
      ...(data ?? { meetup: id }),
    });
    // One connection per message: they are rare, and Azure may freeze the instance in between.
    const { status, body } = await new Promise((resolve, reject) => {
      const session = connect(host);
      const end = (done, value) => {
        clearTimeout(timer);
        session.destroy();
        done(value);
      };
      const timer = setTimeout(() => end(reject, new Error('apns timeout')), TIMEOUT_MS);
      session.on('error', (e) => end(reject, e));
      const stream = session.request({
        ':method': 'POST',
        ':path': `/3/device/${row.token}`,
        authorization,
        'apns-topic': topic,
        'apns-push-type': 'alert',
        'apns-priority': '10',
        'apns-expiration': String(Math.floor(clock() / 1000) + ttl),
        'apns-collapse-id': id,
      });
      let code = 0;
      let text = '';
      stream.setEncoding('utf8');
      stream.on('response', (headers) => (code = headers[':status']));
      stream.on('data', (chunk) => (text += chunk));
      stream.on('error', (e) => end(reject, e));
      stream.on('end', () => end(resolve, { status: code, body: text }));
      stream.end(payload);
    });
    if (status === 200) return 'sent';
    const { reason } = json(body);
    if (status === 410 || reason === 'BadDeviceToken') return 'gone';
    throw new Error(`apns ${status} ${reason ?? ''}`);
  };
}

/** Only the services whose keys are set. A broken key turns one off and leaves the rest working. */
export function sendersFromEnv(env, options) {
  const out = {};
  const add = (kind, make) => {
    try {
      out[kind] = make();
    } catch {
      // Not the error itself: it could quote the key.
      options.log?.(`push: the ${kind} key can't be read`);
    }
  };
  if (env.PUSH_FCM_KEY) add('fcm', () => fcmSender(env.PUSH_FCM_KEY, options));
  if (env.PUSH_APNS_KEY) {
    add('apns', () => apnsSender({
      key: env.PUSH_APNS_KEY,
      keyId: env.PUSH_APNS_KEY_ID,
      teamId: env.PUSH_APNS_TEAM_ID,
      topic: env.PUSH_APNS_TOPIC,
      host: env.PUSH_APNS_HOST || undefined,
    }, options));
  }
  return out;
}

export function createPush(store, { auth, clock = Date.now, senders = {}, log = () => {} }) {
  /** Someone who keeps changing a meeting point must not keep teammates' phones buzzing. */
  const limit = new RateLimiter(60, 10 * 60_000);
  /** Counted apart, so that nothing else can use up what a call for help needs. */
  const sosLimit = new RateLimiter(30, 10 * 60_000);

  return {
    /** Null when the call is not about push. */
    async route(what, req, body, code, now) {
      if (what === 'PUT me/push') {
        const { kind, token, lang, tz } = body;
        if (!Object.hasOwn(TOKEN_RE, kind ?? '') || typeof token !== 'string' || !TOKEN_RE[kind].test(token)) fail(400, 'bad_token');
        let zone = 'UTC';
        try {
          zone = new Intl.DateTimeFormat('en', { timeZone: tz }).resolvedOptions().timeZone;
        } catch {
          // An unknown name: the time is then given in UTC rather than not at all.
        }
        const ctx = await auth(req, code);
        const row = { partitionKey: code, rowKey: ROW + ctx.id, kind, token, lang: Object.hasOwn(TEXT, lang ?? '') ? lang : 'en', tz: zone, at: now };
        await store.put(row);
        // They may have left in the same moment.
        if (!(await store.get(code, `b_${ctx.id}`))) await store.remove(code, row.rowKey);
        // false: this service has no key for that phone, so the app must not promise a push.
        return { status: 200, json: { push: Boolean(senders[kind]) } };
      }
      if (what === 'DELETE me/push') {
        const ctx = await auth(req, code);
        await store.remove(code, ROW + ctx.id);
        return { status: 204 };
      }
      return null;
    },

    remove: (code, memberId) => store.remove(code, ROW + memberId),

    /** Never fails and never takes long: what it announces is already saved. */
    async send(code, { from, who, to, event, id, at, until, data }) {
      const now = clock();
      if (!Object.keys(senders).length || !to.length || !(data ? sosLimit : limit).take(`${code}/${from}`, now)) return;
      const ttl = Math.max(60, Math.round((until - now) / 1000));
      await Promise.all(to.map(async (member) => {
        try {
          const row = await store.get(code, ROW + member);
          if (!row || !senders[row.kind]) return;
          const text = wording(event, { who, at, lang: row.lang, tz: row.tz });
          const sendOnce = () => senders[row.kind](row, { ttl, id, text, event, data });
          // A call for help is worth a second try, because nobody asks for it again.
          const sent = await sendOnce().catch((e) => {
            if (!data) throw e;
            log(`push: ${e?.message}, trying again`);
            return sendOnce();
          });
          if (sent === 'gone') await store.remove(code, row.rowKey, row.etag);
        } catch (e) {
          log(`push: ${e?.message}`);
        }
      }));
    },
  };
}
