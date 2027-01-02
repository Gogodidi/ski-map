import { Component, type ErrorInfo, type ReactNode } from 'react';
import type { SupportedLocale } from '../../locales.ts';

const TEXT: Record<SupportedLocale, { title: string; body: string; reload: string }> = {
  'zh-TW': { title: '3D 地圖發生錯誤', body: '重新載入後可以繼續使用。', reload: '重新載入' },
  ja: { title: '3Dマップでエラーが発生しました', body: '再読み込みすると続けて使えます。', reload: '再読み込み' },
  en: { title: 'The 3D map ran into a problem', body: 'Reload it to carry on.', reload: 'Reload' },
  fr: { title: 'La carte 3D a rencontré un problème', body: 'Rechargez-la pour continuer.', reload: 'Recharger' },
};

/**
 * Keeps a crash in the map page from leaving a blank screen. The page's Back and SOS keys are gone
 * then, so the app is told to show its own.
 */
export class MapErrorBoundary extends Component<
  { locale: SupportedLocale; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Resort map crashed:', error, info);
    try {
      window.AndroidHost?.onChromeReady?.(false);
    } catch {
      // The app is closing the page
    }
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const text = TEXT[this.props.locale];
    return (
      <div className="r3d-root md-crash" role="alert">
        <h2>{text.title}</h2>
        <p>{text.body}</p>
        <button type="button" className="r3d-btn-primary" onClick={() => window.location.reload()}>
          {text.reload}
        </button>
      </div>
    );
  }
}
