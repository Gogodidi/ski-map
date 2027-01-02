/** Where to get the app. The same pages update it. */
export const APPS = {
  android: 'https://stskimap.z11.web.core.windows.net/',
  iphone: 'https://testflight.apple.com/join/64bGTn64',
};

export const TEXT = {
  zh: {
    invited: '邀請你加入滑雪假期', team: '邀請你加入滑雪隊伍', people: (n) => `已有 ${n} 人加入`, days: (n) => `${n} 天`,
    open: '用 App 打開並加入', get: '還沒有 App？',
    android: '下載 Android 版', iphone: '用 TestFlight 安裝 iPhone 版',
    copy: '複製', copied: '已複製',
    privacy: '加入後，同團的人會看到你的名字、頭像和你設定的住宿點。不會自動分享你的位置。',
    teamPrivacy: '加入後，隊友會看到你的名字、頭像，以及你分享的位置。',
    gone: '這個邀請已經失效', goneBody: '假期或隊伍可能已刪除，或邀請碼已更換。請對方重新傳一次連結。',
    broken: '連結不完整', brokenBody: '請回到訊息重新點開，或請對方再傳一次。',
    offline: '讀不到邀請內容', offlineBody: '請確認網路連線，再重新整理。有 App 的話仍可以直接打開。', slow: '試太多次了', slowBody: '請過 10 分鐘再試。',
    getBody: '先安裝 App，再回到這一頁加入。',
    getFirst: '這支手機還沒有 App，先安裝',
    noApp: '出現詢問時，請按「打開」。如果沒有反應，或顯示網址無效，請先安裝 App。',
    s1: '安裝 App',
    s1i: '安裝 App。會先請你裝 Apple 的 TestFlight，裝好後再按一次上面的按鈕',
    back: '回到這一頁',
    tap: '按「用 App 打開並加入」',
    old: '已經有 App？',
    oldBody: '要有「行程」分頁的版本才能加入假期。沒看到「行程」，或加入時顯示「沒有成功」，請先更新 App。iPhone 的新版可能比 Android 晚幾天。',
    update: '更新 App',
    computer: '請用手機打開這個連結，或在手機的 App 輸入下面的邀請碼。',
    code: '也可以在 App 的「行程」按「用邀請碼加入」，輸入這組邀請碼：',
    teamCode: (tab) => `也可以在 App 的「${tab}」輸入這組邀請碼：`,
    teamTab: { iphone: '團隊', android: '小隊', computer: '團隊' },
  },
  ja: {
    invited: 'スキー旅行への招待', team: 'スキーチームへの招待', people: (n) => `${n}人が参加中`, days: (n) => `${n}日間`,
    open: 'アプリで開いて参加', get: 'アプリをお持ちでない方',
    android: 'Android版をダウンロード', iphone: 'TestFlightでiPhone版を入れる',
    copy: 'コピー', copied: 'コピーしました',
    privacy: '参加すると、あなたの名前・アイコン・設定した宿がメンバーに表示されます。位置が自動で共有されることはありません。',
    teamPrivacy: '参加すると、あなたの名前・アイコンと、共有した位置がメンバーに表示されます。',
    gone: 'この招待は無効です', goneBody: '旅行やチームが削除されたか、招待コードが変わりました。もう一度リンクを送ってもらってください。',
    broken: 'リンクが途中で切れています', brokenBody: 'メッセージからもう一度開くか、送り直してもらってください。',
    offline: '招待の内容を読み込めません', offlineBody: '接続を確認して再読み込みしてください。アプリがあれば、そのまま開けます。', slow: '試行回数が多すぎます', slowBody: '10分後にお試しください。',
    getBody: '先にアプリを入れて、このページに戻って参加してください。',
    getFirst: 'アプリがまだありません。先にインストールしてください',
    noApp: '確認が出たら「開く」を押してください。反応がない場合や、アドレスが無効と出る場合は、先にアプリを入れてください。',
    s1: 'アプリをインストール',
    s1i: 'アプリをインストール。先にAppleのTestFlightを求められたら、入れてから上のボタンをもう一度押します',
    back: 'このページに戻る',
    tap: '「アプリで開いて参加」を押す',
    old: 'アプリをお持ちの方',
    oldBody: '旅行に参加するには「旅程」タブのある版が必要です。タブがない場合や、参加時に「うまくいきませんでした」と出る場合は、先にアプリを更新してください。iPhone版はAndroid版より数日遅れることがあります。',
    update: 'アプリを更新',
    computer: 'スマートフォンでこのリンクを開くか、アプリで下の招待コードを入力してください。',
    code: 'アプリの「旅程」で「招待コードで参加」を押し、このコードを入力しても参加できます：',
    teamCode: (tab) => `アプリの「${tab}」でこのコードを入力しても参加できます：`,
    teamTab: { iphone: 'チーム', android: 'チーム', computer: 'チーム' },
  },
  en: {
    invited: "You're invited on a ski trip", team: "You're invited to a ski team", people: (n) => `${n} joined so far`, days: (n) => (n === 1 ? '1 day' : `${n} days`),
    open: 'Open in the App and Join', get: "Don't have the app?",
    android: 'Download for Android', iphone: 'Get the iPhone app on TestFlight',
    copy: 'Copy', copied: 'Copied',
    privacy: 'People on the trip will see your name, your avatar and the lodging you set. Your location is not shared automatically.',
    teamPrivacy: 'Your teammates will see your name, your avatar and the location you share.',
    gone: 'This invite no longer works', goneBody: 'The trip or team may be deleted, or its code has changed. Ask for a new link.',
    broken: 'The link is incomplete', brokenBody: 'Open it again from the message, or ask for it to be sent again.',
    offline: "Can't load the invite", offlineBody: 'Check your connection and reload. If you have the app, you can still open it.', slow: 'Too many tries', slowBody: 'Wait 10 minutes and try again.',
    getBody: 'Install the app first, then come back to this page to join.',
    getFirst: "You don't have the app yet. Install it first",
    noApp: 'If you are asked, tap "Open". If nothing happens, or the address is called invalid, install the app first.',
    s1: 'Install the app',
    s1i: "Install the app. If you are asked to get Apple's TestFlight first, install it and tap the button above again",
    back: 'Come back to this page',
    tap: 'Tap "Open in the App and Join"',
    old: 'Already have the app?',
    oldBody: `To join a trip, your app needs the Trips tab. If you don't see it, or joining says "That didn't work", update the app first. The iPhone version can be a few days later than Android.`,
    update: 'Update the App',
    computer: 'Open this link on your phone, or enter the code below in the app on your phone.',
    code: 'Or enter this code in the app, under Trips, "Join with a code":',
    teamCode: (tab) => `Or enter this code in the app, under ${tab}:`,
    teamTab: { iphone: 'Team', android: 'Team', computer: 'Team' },
  },
  fr: {
    invited: 'Invitation à un séjour au ski', team: 'Invitation dans une équipe de ski', people: (n) => `Déjà ${n} ${n > 1 ? 'participants' : 'participant'}`, days: (n) => (n > 1 ? `${n} jours` : `${n} jour`),
    open: 'Ouvrir dans l’app et rejoindre', get: 'Vous n’avez pas l’app ?',
    android: 'Télécharger pour Android', iphone: 'Installer l’app iPhone avec TestFlight',
    copy: 'Copier', copied: 'Copié',
    privacy: 'Les participants verront votre nom, votre avatar et l’hébergement que vous indiquez. Votre position n’est pas partagée automatiquement.',
    teamPrivacy: 'Vos coéquipiers verront votre nom, votre avatar et la position que vous partagez.',
    gone: 'Cette invitation n’est plus valable', goneBody: 'Le séjour ou l’équipe a peut-être été supprimé, ou le code a changé. Demandez un nouveau lien.',
    broken: 'Le lien est incomplet', brokenBody: 'Rouvrez-le depuis le message, ou demandez qu’on vous le renvoie.',
    offline: 'Impossible de charger l’invitation', offlineBody: 'Vérifiez votre connexion et rechargez la page. Si vous avez l’app, vous pouvez quand même l’ouvrir.', slow: 'Trop de tentatives', slowBody: 'Attendez 10 minutes et réessayez.',
    getBody: 'Installez d’abord l’app, puis revenez sur cette page pour rejoindre.',
    getFirst: 'Vous n’avez pas encore l’app. Installez-la d’abord',
    noApp: 'Si on vous le demande, touchez « Ouvrir ». S’il ne se passe rien, ou si l’adresse est dite non valide, installez d’abord l’app.',
    s1: 'Installez l’app',
    s1i: 'Installez l’app. Si on vous demande d’abord TestFlight, d’Apple, installez-le puis touchez de nouveau le bouton ci-dessus',
    back: 'Revenez sur cette page',
    tap: 'Touchez « Ouvrir dans l’app et rejoindre »',
    old: 'Vous avez déjà l’app ?',
    oldBody: 'Pour rejoindre un séjour, l’app doit avoir l’onglet « Séjours ». S’il n’y est pas, ou si l’app affiche « Cela n’a pas marché », mettez-la d’abord à jour. La version iPhone peut arriver quelques jours après celle d’Android.',
    update: 'Mettre à jour l’app',
    computer: 'Ouvrez ce lien sur votre téléphone, ou saisissez le code ci-dessous dans l’app.',
    code: 'Ou saisissez ce code dans l’app, onglet « Séjours », « Rejoindre avec un code » :',
    teamCode: (tab) => `Ou saisissez ce code dans l’app, onglet « ${tab} » :`,
    teamTab: { iphone: 'Équipe', android: 'Équipe', computer: 'Équipe' },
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
  const format = new Intl.DateTimeFormat({ zh: 'zh-TW', ja: 'ja', en: 'en', fr: 'fr' }[lang], { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
  return start === end ? format.format(at(start)) : format.formatRange(at(start), at(end));
}
export const length = ({ start, end }) => Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1;

/** iPads call themselves Macs, but a Mac has no touch screen. */
export const device = ({ userAgent, maxTouchPoints = 0 }) =>
  /Android/.test(userAgent) ? 'android' : /iPhone|iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1) ? 'iphone' : 'computer';

/** Android says itself whether the app is there. If not, it comes back to the page at `here`, which then starts with installing. */
export const appLink = (code, userAgent, here) =>
  /Android/.test(userAgent)
    ? `intent://join/${code}#Intent;scheme=skiresort3d;package=com.ericlin.skimap;S.browser_fallback_url=${encodeURIComponent(`${here}?get#${code}`)};end`
    : `skiresort3d://join/${code}`;
