/** Where to get the app. An empty iPhone address means that TestFlight has no open link yet. */
export const APPS = {
  android: 'https://stskimap.z11.web.core.windows.net/',
  iphone: 'https://testflight.apple.com/join/64bGTn64',
};

export const TEXT = {
  zh: {
    invited: '邀請你加入滑雪假期', team: '邀請你加入滑雪隊伍', people: (n) => `已有 ${n} 人加入`, days: (n) => `${n} 天`,
    open: '用 App 打開並加入', get: '還沒有 App？', getBody: '先安裝，再回到這個連結點「用 App 打開並加入」。',
    android: '下載 Android 版', iphone: '用 TestFlight 安裝 iPhone 版', iphoneSoon: 'iPhone 版目前要由邀請你的人另外加入測試名單，請直接問對方。',
    code: '打不開的話，在 App 的「加入假期」輸入這組邀請碼：', copy: '複製', copied: '已複製',
    privacy: '加入後，同團的人會看到你的名字、頭像和你設定的住宿點。不會自動分享你的位置。',
    teamPrivacy: '加入後，隊友會看到你的名字、頭像，以及你分享的位置。',
    gone: '這個邀請已經失效', goneBody: '假期可能已刪除，或邀請碼已更換。請對方重新傳一次連結。',
    broken: '連結不完整', brokenBody: '請回到訊息重新點開，或請對方再傳一次。',
    offline: '讀不到假期內容', offlineBody: '請確認網路連線，再重新整理。有 App 的話仍可以直接打開。', slow: '試太多次了', slowBody: '請過 10 分鐘再試。',
  },
  ja: {
    invited: 'スキー旅行への招待', team: 'スキーチームへの招待', people: (n) => `${n}人が参加中`, days: (n) => `${n}日間`,
    open: 'アプリで開いて参加', get: 'アプリをお持ちでない方', getBody: 'インストールしてからこのリンクに戻り、「アプリで開いて参加」を押してください。',
    android: 'Android版をダウンロード', iphone: 'TestFlightでiPhone版を入れる', iphoneSoon: 'iPhone版は、招待した人がテスターとして追加する必要があります。直接お問い合わせください。',
    code: '開けないときは、アプリの「旅行に参加」でこの招待コードを入力してください：', copy: 'コピー', copied: 'コピーしました',
    privacy: '参加すると、あなたの名前・アイコン・設定した宿がメンバーに表示されます。位置が自動で共有されることはありません。',
    teamPrivacy: '参加すると、あなたの名前・アイコンと、共有した位置がメンバーに表示されます。',
    gone: 'この招待は無効です', goneBody: '旅行が削除されたか、招待コードが変わりました。もう一度リンクを送ってもらってください。',
    broken: 'リンクが途中で切れています', brokenBody: 'メッセージからもう一度開くか、送り直してもらってください。',
    offline: '旅行の内容を読み込めません', offlineBody: '接続を確認して再読み込みしてください。アプリがあれば、そのまま開けます。', slow: '試行回数が多すぎます', slowBody: '10分後にお試しください。',
  },
  en: {
    invited: "You're invited on a ski trip", team: "You're invited to a ski team", people: (n) => `${n} joined so far`, days: (n) => (n === 1 ? '1 day' : `${n} days`),
    open: 'Open in the App and Join', get: "Don't have the app?", getBody: 'Install it first, then come back to this link and tap "Open in the App and Join".',
    android: 'Download for Android', iphone: 'Get the iPhone app on TestFlight', iphoneSoon: 'For iPhone, the person who invited you has to add you as a tester. Please ask them.',
    code: "If it doesn't open, enter this code under Join a Trip in the app:", copy: 'Copy', copied: 'Copied',
    privacy: 'People on the trip will see your name, your avatar and the lodging you set. Your location is not shared automatically.',
    teamPrivacy: 'Your teammates will see your name, your avatar and the location you share.',
    gone: 'This invite no longer works', goneBody: 'The trip may be deleted, or its code has changed. Ask for a new link.',
    broken: 'The link is incomplete', brokenBody: 'Open it again from the message, or ask for it to be sent again.',
    offline: "Can't load the trip", offlineBody: 'Check your connection and reload. If you have the app, you can still open it.', slow: 'Too many tries', slowBody: 'Wait 10 minutes and try again.',
  },
};

export const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;

/** The code comes after `#`, so that it stays out of addresses that servers and chat previews see. */
export const codeFrom = (hash) => {
  const code = hash.replace(/^#/, '').trim().toUpperCase();
  return CODE_RE.test(code) ? code : null;
};

/** "2/13 – 2/20, 2027" the way each language writes it. The dates are calendar days, not moments. */
export function dates({ start, end }, lang) {
  const at = (day) => new Date(`${day}T00:00:00Z`);
  const format = new Intl.DateTimeFormat({ zh: 'zh-TW', ja: 'ja', en: 'en' }[lang], { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
  return start === end ? format.format(at(start)) : format.formatRange(at(start), at(end));
}
export const length = ({ start, end }) => Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1;

/** Android says itself whether the app is there and otherwise goes on to the download page. */
export const appLink = (code, userAgent) =>
  /Android/.test(userAgent)
    ? `intent://join/${code}#Intent;scheme=skiresort3d;package=com.ericlin.skimap;S.browser_fallback_url=${encodeURIComponent(APPS.android)};end`
    : `skiresort3d://join/${code}`;
