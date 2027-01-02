import { useEffect, useState } from 'react';
import {
  formatMinutesAgo,
  type WatchConnectionState,
  type WatchSessionData,
} from '../data/watchSessionClient.ts';
import type { SupportedLocale } from './locales.ts';

interface WatchOverlayBannerProps {
  session: WatchSessionData | null;
  state: WatchConnectionState;
  locale: SupportedLocale;
  onFocusLocation?: () => void;
}

const COPY = {
  'zh-TW': {
    loading: '正在連線平安回報頁面…',
    unconfigured: '尚未設定 Firebase 即時資料庫（VITE_FIREBASE_RTDB_URL）。請在 .env.local 或部署環境變數中填入你自己的 Firebase RTDB 網址。',
    notFound: '找不到這個平安回報連結，可能已結束或被刪除。',
    live: '即時連線中',
    offlineStale: (ago: string) => `訊號中斷・顯示最後位置（${ago}）`,
    overdue: '已逾時未回報！請留意安全',
    sos: '緊急 SOS 警示中！',
    safeReturned: '已平安下山（追蹤已結束）',
    elevation: '海拔',
    speed: '速度',
    battery: '電量',
    lastUpdate: '最後更新',
    expectedReturn: '預計收工',
    focusBtn: '定位到位置',
    emergencyTitle: '緊急聯絡資訊',
    patrol: '雪場巡邏隊',
    dial119: '日本救護 119',
    dial112: '法國緊急電話 112',
    copyCoords: '複製座標',
    copied: '已複製',
    collapse: '收合',
    expand: '展開',
  },
  ja: {
    loading: '下山報告のページに接続中…',
    unconfigured: 'Firebase Realtime Database（VITE_FIREBASE_RTDB_URL）が未設定です。.env.local またはデプロイ環境変数にご自身の Firebase RTDB URL を設定してください。',
    notFound: 'この下山報告リンクは見つかりません（終了・削除済みの可能性があります）。',
    live: 'リアルタイム接続中',
    offlineStale: (ago: string) => `圏外・最終位置を表示（${ago}）`,
    overdue: '予定時刻を超過しています！',
    sos: '緊急 SOS 警告中！',
    safeReturned: '無事に下山しました',
    elevation: '標高',
    speed: '速度',
    battery: '電池',
    lastUpdate: '最終更新',
    expectedReturn: '下山予定',
    focusBtn: '位置へ移動',
    emergencyTitle: '緊急連絡先',
    patrol: 'パトロール',
    dial119: '救急 119',
    dial112: 'フランス緊急通報 112',
    copyCoords: '座標をコピー',
    copied: 'コピー済',
    collapse: '折りたたむ',
    expand: '展開',
  },
  en: {
    loading: 'Connecting to the safe return page…',
    unconfigured: 'Firebase RTDB (VITE_FIREBASE_RTDB_URL) is not configured. Please set your own Firebase RTDB URL in .env.local or your hosting environment variables.',
    notFound: 'Safe return link not found. It may have ended or been deleted.',
    live: 'Live Tracking',
    offlineStale: (ago: string) => `Signal lost · Last known (${ago})`,
    overdue: 'Overdue! Expected return exceeded',
    sos: 'EMERGENCY SOS ALERT!',
    safeReturned: 'Back safely (sharing ended)',
    elevation: 'Ele',
    speed: 'Speed',
    battery: 'Battery',
    lastUpdate: 'Updated',
    expectedReturn: 'Return',
    focusBtn: 'Focus pin',
    emergencyTitle: 'Emergency Contacts',
    patrol: 'Ski Patrol',
    dial119: 'Japan 119',
    dial112: 'France 112',
    copyCoords: 'Copy coords',
    copied: 'Copied',
    collapse: 'Hide',
    expand: 'Expand',
  },
  fr: {
    loading: 'Connexion à la page de retour…',
    unconfigured: 'Firebase RTDB (VITE_FIREBASE_RTDB_URL) n’est pas configuré. Indiquez votre propre adresse Firebase RTDB dans .env.local ou dans les variables d’environnement.',
    notFound: 'Lien introuvable. Le partage est peut-être terminé ou supprimé.',
    live: 'Suivi en direct',
    offlineStale: (ago: string) => `Signal perdu · dernière position (${ago})`,
    overdue: 'Heure de retour prévue dépassée !',
    sos: 'ALERTE SOS !',
    safeReturned: 'Bien de retour (partage terminé)',
    elevation: 'Alt.',
    speed: 'Vitesse',
    battery: 'Batterie',
    lastUpdate: 'Mis à jour',
    expectedReturn: 'Retour',
    focusBtn: 'Voir la position',
    emergencyTitle: 'Numéros d’urgence',
    patrol: 'Secours sur pistes',
    dial119: 'Japon 119',
    dial112: 'France 112',
    copyCoords: 'Copier les coordonnées',
    copied: 'Copié',
    collapse: 'Masquer',
    expand: 'Afficher',
  },
} as const;

export function WatchOverlayBanner({
  session,
  state,
  locale,
  onFocusLocation,
}: WatchOverlayBannerProps) {
  const t = COPY[locale] ?? COPY['zh-TW'];
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [copied, setCopied] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (state === 'sos' || state === 'overdue') {
      setCollapsed(false);
    }
  }, [state]);

  if (state === 'loading' || state === 'not_found' || state === 'unconfigured') {
    const message =
      state === 'loading'
        ? t.loading
        : state === 'unconfigured'
          ? t.unconfigured
          : t.notFound;
    return (
      <div className={`watch-banner is-${state}`} role="status">
        <div className="watch-banner-status">
          <span className="watch-dot" />
          <span>{message}</span>
        </div>
      </div>
    );
  }

  if (!session) return null;
  const loc = session.lastLocation;
  const agoStr = loc ? formatMinutesAgo(nowMs - loc.updatedAtMs, locale) : '';

  let badgeText: string;
  if (state === 'live') badgeText = t.live;
  else if (state === 'offline_stale') badgeText = t.offlineStale(agoStr);
  else if (state === 'overdue') badgeText = t.overdue;
  else if (state === 'sos') badgeText = t.sos;
  else badgeText = t.safeReturned;

  const showEmergency = state === 'offline_stale' || state === 'overdue' || state === 'sos';
  const lastTimeStr = loc
    ? new Date(loc.updatedAtMs).toLocaleTimeString(locale === 'en' ? 'en-US' : locale, {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';
  const returnTimeStr = session.expectedReturnAtMs
    ? new Date(session.expectedReturnAtMs).toLocaleTimeString(locale === 'en' ? 'en-US' : locale, {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const handleCopyCoords = () => {
    if (!loc) return;
    const text = `${loc.lat.toFixed(6)}, ${loc.lon.toFixed(6)}`;
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  };

  if (collapsed) {
    return (
      <aside className={`watch-banner is-${state} is-collapsed`} aria-live="polite">
        <button
          type="button"
          className="watch-banner-pill"
          onClick={() => setCollapsed(false)}
          aria-expanded={false}
          aria-label={t.expand}
        >
          <span className="watch-dot" />
          <span className="watch-banner-pill-text">
            {badgeText} · {session.skierName}
          </span>
          <span className="watch-banner-chevron" aria-hidden="true">▾</span>
        </button>
      </aside>
    );
  }

  return (
    <aside className={`watch-banner is-${state}`} aria-live="polite">
      <div className="watch-banner-header">
        <span className="watch-banner-status">
          <span className="watch-dot" />
          <span>{badgeText}</span>
        </span>
        <button
          type="button"
          className="watch-banner-toggle"
          onClick={() => setCollapsed(true)}
          aria-expanded={true}
          aria-label={t.collapse}
        >
          <span>{t.collapse}</span>
          <span aria-hidden="true">▴</span>
        </button>
      </div>

      <div className="watch-banner-title">
        <strong>{session.skierName}</strong>
        {session.resortName && <span className="watch-banner-resort"> · {session.resortName}</span>}
      </div>

      <div className="watch-banner-metrics">
        {loc?.ele != null && (
          <span>
            {t.elevation} <b>{Math.round(loc.ele)}m</b>
          </span>
        )}
        {loc?.speedMps != null && (
          <span>
            {t.speed} <b>{Math.round(loc.speedMps * 3.6)} km/h</b>
          </span>
        )}
        {loc?.batteryPct != null && (
          <span>
            {t.battery} <b>{loc.batteryPct}%</b>
          </span>
        )}
        <span>
          {t.lastUpdate} <b>{lastTimeStr}</b>
        </span>
        {returnTimeStr && (
          <span>
            {t.expectedReturn} <b>{returnTimeStr}</b>
          </span>
        )}
      </div>

      {session.note && <p className="watch-banner-note">{session.note}</p>}

      {loc && (
        <div className="watch-banner-actions">
          {onFocusLocation && (
            <button type="button" className="watch-btn is-primary" onClick={onFocusLocation}>
              {t.focusBtn}
            </button>
          )}
          <button type="button" className="watch-btn" onClick={handleCopyCoords}>
            {copied ? t.copied : t.copyCoords}
          </button>
          <a
            className="watch-btn"
            href={`https://maps.google.com/?q=${loc.lat.toFixed(6)},${loc.lon.toFixed(6)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Google Maps
          </a>
        </div>
      )}

      {showEmergency && (
        <div className="watch-banner-emergency">
          <div className="watch-banner-emergency-title">{t.emergencyTitle}</div>
          <div className="watch-banner-emergency-links">
            {session.patrolPhone && (
              <a href={`tel:${session.patrolPhone}`}>
                {t.patrol}: {session.patrolPhone}
              </a>
            )}
            {session.resortId === 'paradiski' ? (
              <a href="tel:112">{t.dial112}</a>
            ) : (
              <a href="tel:119">{t.dial119}</a>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
