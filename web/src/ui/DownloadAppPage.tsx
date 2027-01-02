import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { SupportedLocale } from './locales.ts';

const APK_DOWNLOAD_URL =
  'https://github.com/cheanlee0321/3d_ski_resort_map_android-releases/releases/latest/download/app-release.apk';
const ANDROID_LATEST_RELEASE_API_URL =
  'https://api.github.com/repos/cheanlee0321/3d_ski_resort_map_android-releases/releases/latest';

const IPA_DOWNLOAD_URL =
  'https://github.com/cheanlee0321/3d_ski_resort_map_ios-releases/releases/latest/download/SkiResort3D-unsigned.ipa';
const IOS_LATEST_RELEASE_API_URL =
  'https://api.github.com/repos/cheanlee0321/3d_ski_resort_map_ios-releases/releases/latest';

export function DownloadAppPage({ locale }: { locale: SupportedLocale }) {
  const [androidQrDataUrl, setAndroidQrDataUrl] = useState<string>('');
  const [iosQrDataUrl, setIosQrDataUrl] = useState<string>('');
  const [apkVersion, setApkVersion] = useState<string | null>(null);
  const [iosVersion, setIosVersion] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    const fetchLatestTag = (url: string, onTag: (tag: string) => void) => {
      fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/vnd.github+json' },
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { tag_name?: unknown } | null) => {
          if (active && typeof data?.tag_name === 'string' && data.tag_name.trim()) {
            onTag(data.tag_name.trim());
          }
        })
        .catch(() => {});
    };

    fetchLatestTag(ANDROID_LATEST_RELEASE_API_URL, setApkVersion);
    fetchLatestTag(IOS_LATEST_RELEASE_API_URL, setIosVersion);

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  useEffect(() => {
    let active = true;

    QRCode.toDataURL(APK_DOWNLOAD_URL, {
      width: 220,
      margin: 2,
      color: {
        dark: '#0f2744',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setAndroidQrDataUrl(url);
      })
      .catch(() => {});

    QRCode.toDataURL(IPA_DOWNLOAD_URL, {
      width: 220,
      margin: 2,
      color: {
        dark: '#18181b',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setIosQrDataUrl(url);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const copy =
    locale === 'ja'
      ? {
          pageTitle: 'モバイルアプリをダウンロード',
          pageSubtitle:
            'オフライン3Dスキー場マップ — Android / iOS どちらも軽量版で、インストール後に必要なスキー場だけアプリ内で選択ダウンロードできます。',
          android: {
            heading: 'Android',
            badge: 'Android 8.0+ · Signed Release APK',
            downloadBtn: 'Android APK をダウンロード',
            qrHint: 'スマホのカメラで QR コードを読み取って APK を直接ダウンロード',
            tipsTitle: 'インストール時のご注意',
            tips: [
              'LINE などのアプリ内ブラウザで開いた場合は、右上のメニューから「Chrome / ブラウザで開く」を選択してください。',
              'Google Play ストア外からのインストールの為、初回のみ「不明なアプリのインストールを許可」および Play プロテクトの「インストールを続行」が必要です。',
              'アプリ本体は軽量版です。インストール後、行きたいスキー場の3Dマップ（約7〜10MB）をアプリ内で個別にダウンロードできます。',
            ],
          },
          ios: {
            heading: 'iOS (iPhone / iPad)',
            badge: 'iOS 16.0+ · Unsigned IPA (Sideload)',
            downloadBtn: 'iOS IPA をダウンロード',
            qrHint: 'iPhone のカメラで QR コードを読み取って IPA をダウンロード',
            stepsTitle: 'IPA インストール手順（無料サイドロード）',
            steps: [
              'SkiResort3D-unsigned.ipa をダウンロードします（未署名 IPA のため Safari から直接インストールはできません）。',
              '方法 A — Sideloadly（Windows / macOS）：PC に Sideloadly を入れ、iPhone を接続。IPA をドラッグ＆ドロップして Apple ID を入力し「Start」でインストールします。',
              '方法 B — AltStore / SideStore（iPhone 単体更新）：iPhone で QR コードから IPA をダウンロード後、「ファイル」アプリから SideStore / AltStore へ共有してインストールします（SideStore なら Wi-Fi で更新可能）。',
              '初回起動前に「設定 → 一般 → VPN とデバイス管理」で開発者証明書を信頼し、「設定 → プライバシーとセキュリティ → デベロッパモード」をオンにしてください。',
              '無料 Apple ID で署名したアプリは7日ごとに再署名が必要です（再署名しても記録やダウンロード済みスキー場データは保持されます）。インストール後、81箇所の3Dマップ（約7〜10MB/場）をアプリ内で個別ダウンロードできます。',
            ],
          },
        }
      : locale === 'en' || locale === 'fr'
        ? {
            pageTitle: 'Download Mobile App',
            pageSubtitle:
              'Offline 3D Ski Resort Map — lightweight builds for Android and iOS. Download only the resorts you need inside the app.',
            android: {
              heading: 'Android',
              badge: 'Android 8.0+ · Signed Release APK',
              downloadBtn: 'Download Android APK',
              qrHint: 'Scan this QR code with your phone to download the APK directly',
              tipsTitle: 'Installation Notes',
              tips: [
                'If you opened this page inside LINE or another in-app browser, tap the menu and choose "Open in Chrome / System Browser".',
                'Because this APK is distributed directly outside Google Play, Android will ask you to allow "Install unknown apps" and confirm Google Play Protect.',
                'The APK is lightweight. Once installed, you can download individual 3D ski resort packs (~7–10 MB each) inside the app for offline use.',
              ],
            },
            ios: {
              heading: 'iOS (iPhone / iPad)',
              badge: 'iOS 16.0+ · Unsigned IPA (Sideload)',
              downloadBtn: 'Download iOS IPA',
              qrHint: 'Scan this QR code on iPhone to download the IPA file',
              stepsTitle: 'IPA Installation Steps (Free Sideload)',
              steps: [
                'Download SkiResort3D-unsigned.ipa. Unsigned IPA files cannot be installed directly from Safari.',
                'Option A — Sideloadly (Windows / macOS): Connect your iPhone to your computer, drag the .ipa into Sideloadly, enter your Apple ID, and click Start.',
                'Option B — AltStore / SideStore: Download the .ipa on your iPhone using the QR code, then share it from the Files app into AltStore or SideStore to install (SideStore supports wireless refreshes).',
                'Before first launch, trust the developer certificate in Settings → General → VPN & Device Management, and enable Settings → Privacy & Security → Developer Mode.',
                'Free Apple ID signatures expire every 7 days — simply refresh/re-sign to keep all recorded tracks and downloaded resort packs intact. After installing, you can download any of the 81 offline 3D resort packs (~7–10 MB each) inside the app.',
              ],
            },
          }
        : {
            pageTitle: '下載手機 App',
            pageSubtitle:
              '離線 3D 雪場地圖 — Android 與 iOS 皆採輕量版安裝，開啟 App 後可自行挑選想去的雪場下載離線圖資。',
            android: {
              heading: 'Android',
              badge: 'Android 8.0+ · Signed Release APK',
              downloadBtn: '下載 Android APK',
              qrHint: '使用手機掃描 QR Code 直接下載最新版 APK',
              tipsTitle: '安裝注意事項',
              tips: [
                '若您是使用 LINE 或社群軟體的內建瀏覽器掃碼開啟，請點右上角選單選擇「以 Chrome / 預設瀏覽器開啟」，否則可能無法下載 APK。',
                '由於此版本為直接下載安裝（非 Google Play 商店），首次安裝時系統會提示「允許安裝未知應用程式」與 Play Protect 確認，選擇「仍要安裝」即可。',
                'APK 本體已瘦身，安裝完成後只需在 App 內點擊想去的雪場即可下載離線 3D 圖資（單場約 7~10 MB）。',
              ],
            },
            ios: {
              heading: 'iOS (iPhone / iPad)',
              badge: 'iOS 16.0+ · Unsigned IPA (Sideload)',
              downloadBtn: '下載 iOS IPA',
              qrHint: '使用 iPhone 掃描 QR Code 下載最新版 IPA',
              stepsTitle: 'IPA 側載安裝步驟（免費方案）',
              steps: [
                '下載 SkiResort3D-unsigned.ipa（因未經 App Store 簽章，無法直接從 Safari 點擊安裝，需透過側載工具簽章安裝）。',
                '方式 A — Sideloadly（Windows / macOS 電腦）：安裝 Sideloadly 並用傳輸線連接 iPhone，將 .ipa 拖入視窗、輸入 Apple ID 後按「Start」即可安裝。',
                '方式 B — AltStore / SideStore（手機直接續簽）：用 iPhone 掃描上方 QR Code 下載 .ipa 後，從「檔案」App 分享至 SideStore / AltStore 安裝（SideStore 支援 Wi-Fi 自動續簽）。',
                '安裝完成後首次開啟前，請至「設定 → 一般 → VPN 與裝置管理」信任開發者憑證，並至「設定 → 隱私權與安全性 → 開發者模式」開啟開發者模式。',
                '免費 Apple ID 簽章每 7 天需重新續簽一次（續簽後滑行紀錄與已下載雪場圖資都會完整保留）。開啟後即可在 App 內按需下載 81 座離線 3D 雪場圖資（單場約 7~10 MB）。',
              ],
            },
          };

  return (
    <div style={{ maxWidth: 780, margin: '28px auto', padding: '0 16px' }}>
      <header style={{ marginBottom: 20 }}>
        <h1 style={{ margin: '0 0 8px', fontSize: 26, fontWeight: 800, color: '#0f2744' }}>
          {copy.pageTitle}
        </h1>
        <p style={{ margin: 0, fontSize: 15, color: '#4d657d', lineHeight: 1.6 }}>
          {copy.pageSubtitle}
        </p>
      </header>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        {/* Android Section */}
        <section
          aria-labelledby="download-android-heading"
          style={{
            padding: '24px 22px',
            background: '#ffffff',
            borderRadius: 16,
            border: '1px solid #d9e4ef',
            boxShadow: '0 8px 28px rgba(15, 39, 68, 0.08)',
            color: '#13283f',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              marginBottom: 16,
            }}
          >
            <h2 id="download-android-heading" style={{ margin: 0, fontSize: 21, fontWeight: 800, color: '#1967d2' }}>
              {copy.android.heading}
            </h2>
            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: '#1e4e8c',
                background: '#e8f1fb',
                padding: '4px 10px',
                borderRadius: 999,
              }}
            >
              {copy.android.badge}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 24,
              alignItems: 'center',
              justifyContent: 'center',
              padding: 20,
              background: '#f5f9fd',
              borderRadius: 12,
              border: '1px solid #e1ebf5',
              marginBottom: 18,
            }}
          >
            {androidQrDataUrl && (
              <div style={{ textAlign: 'center' }}>
                <img
                  src={androidQrDataUrl}
                  alt="Download Android App QR Code"
                  width={188}
                  height={188}
                  style={{
                    borderRadius: 10,
                    border: '1px solid #dbe6f2',
                    background: '#ffffff',
                    padding: 6,
                  }}
                />
                <div style={{ fontSize: 12, color: '#5b7289', marginTop: 8, maxWidth: 200 }}>
                  {copy.android.qrHint}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 220 }}>
              <a
                href={APK_DOWNLOAD_URL}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '14px 22px',
                  borderRadius: 10,
                  background: '#1967d2',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: 15,
                  textDecoration: 'none',
                  boxShadow: '0 4px 12px rgba(25, 103, 210, 0.25)',
                }}
              >
                {copy.android.downloadBtn}
                {apkVersion ? ` (${apkVersion})` : ''}
              </a>
              <div style={{ fontSize: 12, color: '#64798e', textAlign: 'center' }}>
                app-release.apk
              </div>
            </div>
          </div>

          <div
            style={{
              background: '#fffbeb',
              border: '1px solid #fde68a',
              borderRadius: 10,
              padding: '14px 18px',
            }}
          >
            <div style={{ fontWeight: 700, fontSize: 14, color: '#92400e', marginBottom: 8 }}>
              {copy.android.tipsTitle}
            </div>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: '#78350f', lineHeight: 1.7 }}>
              {copy.android.tips.map((tip, i) => (
                <li key={i}>{tip}</li>
              ))}
            </ul>
          </div>
        </section>

        {/* iOS Section */}
        <section
          aria-labelledby="download-ios-heading"
          style={{
            padding: '24px 22px',
            background: '#ffffff',
            borderRadius: 16,
            border: '1px solid #e4e4e7',
            boxShadow: '0 8px 28px rgba(24, 24, 27, 0.07)',
            color: '#18181b',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              marginBottom: 16,
            }}
          >
            <h2 id="download-ios-heading" style={{ margin: 0, fontSize: 21, fontWeight: 800, color: '#18181b' }}>
              {copy.ios.heading}
            </h2>
            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: '#3f3f46',
                background: '#f4f4f5',
                padding: '4px 10px',
                borderRadius: 999,
              }}
            >
              {copy.ios.badge}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 24,
              alignItems: 'center',
              justifyContent: 'center',
              padding: 20,
              background: '#fafafa',
              borderRadius: 12,
              border: '1px solid #e4e4e7',
              marginBottom: 18,
            }}
          >
            {iosQrDataUrl && (
              <div style={{ textAlign: 'center' }}>
                <img
                  src={iosQrDataUrl}
                  alt="Download iOS App QR Code"
                  width={188}
                  height={188}
                  style={{
                    borderRadius: 10,
                    border: '1px solid #e4e4e7',
                    background: '#ffffff',
                    padding: 6,
                  }}
                />
                <div style={{ fontSize: 12, color: '#52525b', marginTop: 8, maxWidth: 200 }}>
                  {copy.ios.qrHint}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 220 }}>
              <a
                href={IPA_DOWNLOAD_URL}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '14px 22px',
                  borderRadius: 10,
                  background: '#18181b',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: 15,
                  textDecoration: 'none',
                  boxShadow: '0 4px 12px rgba(24, 24, 27, 0.22)',
                }}
              >
                {copy.ios.downloadBtn}
                {iosVersion ? ` (${iosVersion})` : ''}
              </a>
              <div style={{ fontSize: 12, color: '#71717a', textAlign: 'center' }}>
                SkiResort3D-unsigned.ipa
              </div>
            </div>
          </div>

          <div
            style={{
              background: '#f4f4f5',
              border: '1px solid #e4e4e7',
              borderRadius: 10,
              padding: '14px 18px',
            }}
          >
            <div style={{ fontWeight: 700, fontSize: 14, color: '#18181b', marginBottom: 8 }}>
              {copy.ios.stepsTitle}
            </div>
            <ol style={{ margin: 0, paddingLeft: 20, fontSize: 13, color: '#3f3f46', lineHeight: 1.75 }}>
              {copy.ios.steps.map((step, i) => (
                <li key={i} style={{ marginBottom: 4 }}>
                  {step}
                </li>
              ))}
            </ol>
          </div>
        </section>
      </div>
    </div>
  );
}
