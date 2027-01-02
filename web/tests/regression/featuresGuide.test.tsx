import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FEATURE_IDS, getFeaturesGuideContent, isValidFeatureId } from '../../src/data/featuresGuideData.ts';
import { FeaturesGuidePage } from '../../src/ui/FeaturesGuidePage.tsx';
import type { SupportedLocale } from '../../src/ui/locales.ts';

function renderGuide(
  overrides: Partial<React.ComponentProps<typeof FeaturesGuidePage>> = {},
) {
  const onSelectFeature = overrides.onSelectFeature ?? vi.fn();
  const onOpenResort = overrides.onOpenResort ?? vi.fn();
  const onOpenExplore = overrides.onOpenExplore ?? vi.fn();
  const onOpenDownload = overrides.onOpenDownload ?? vi.fn();
  const result = render(
    <FeaturesGuidePage
      locale={overrides.locale ?? 'zh-TW'}
      activeFeatureId={overrides.activeFeatureId ?? null}
      onSelectFeature={onSelectFeature}
      onOpenResort={onOpenResort}
      onOpenExplore={onOpenExplore}
      onOpenDownload={onOpenDownload}
    />,
  );
  return { onSelectFeature, onOpenResort, onOpenExplore, onOpenDownload, ...result };
}

describe('FeaturesGuidePage', () => {
  it('validates feature IDs and renders all 9 core overview cards plus Firebase subnav tab in zh-TW, ja, and en', () => {
    expect(isValidFeatureId('3d-resort')).toBe(true);
    expect(isValidFeatureId('safety-ar')).toBe(true);
    expect(isValidFeatureId('firebase-setup')).toBe(true);
    expect(isValidFeatureId('non-existent')).toBe(false);
    expect(isValidFeatureId(null)).toBe(false);
    expect(FEATURE_IDS.length).toBe(10);

    for (const locale of ['zh-TW', 'ja', 'en', 'fr'] as SupportedLocale[]) {
      const content = getFeaturesGuideContent(locale);
      const { container, unmount } = renderGuide({ locale });
      expect(container.querySelectorAll('.fg-card').length).toBe(9);
      // 1 overview tab + 10 subpage tabs (including firebase-setup)
      expect(container.querySelectorAll('.fg-subnav-tab').length).toBe(11);
      expect(screen.getByRole('heading', { level: 1, name: content.heroTitle })).toBeInTheDocument();
      expect(container.querySelectorAll('.fg-table tbody tr').length).toBe(10);
      expect(container.querySelectorAll('.fg-table thead th').length).toBe(4);
      expect(container.querySelector('.fg-firebase-section')).toBeInTheDocument();
      expect(container.querySelectorAll('.fg-firebase-item').length).toBe(2);
      unmount();
    }
  });

  it('filters overview cards by platform (all / web / app)', () => {
    const content = getFeaturesGuideContent('zh-TW');
    const { container } = renderGuide({ locale: 'zh-TW' });

    expect(container.querySelectorAll('.fg-card').length).toBe(9);

    // Web filter: 6 both + 1 hybrid = 7
    fireEvent.click(screen.getByRole('button', { name: content.filterWeb }));
    expect(container.querySelectorAll('.fg-card').length).toBe(7);

    // App filter: 6 both + 2 app + 1 hybrid = 9
    fireEvent.click(screen.getByRole('button', { name: content.filterApp }));
    expect(container.querySelectorAll('.fg-card').length).toBe(9);

    // App-only filter: 2 app-exclusive features
    fireEvent.click(screen.getByRole('button', { name: content.filterAppOnly }));
    expect(container.querySelectorAll('.fg-card').length).toBe(2);

    // Back to all
    fireEvent.click(screen.getByRole('button', { name: content.filterAll }));
    expect(container.querySelectorAll('.fg-card').length).toBe(9);
  });

  it('filters overview cards by keyword search and supports empty reset', () => {
    const content = getFeaturesGuideContent('zh-TW');
    const { container } = renderGuide({ locale: 'zh-TW' });
    const search = screen.getByRole('searchbox');

    fireEvent.change(search, { target: { value: 'BLE' } });
    expect(container.querySelectorAll('.fg-card').length).toBe(1);

    fireEvent.change(search, { target: { value: 'Firebase' } });
    expect(container.querySelectorAll('.fg-card').length).toBe(2);

    fireEvent.change(search, { target: { value: 'NO_SUCH_FEATURE_XYZ' } });
    expect(container.querySelectorAll('.fg-card').length).toBe(0);
    expect(screen.getByRole('status')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: content.resetFiltersLabel }));
    expect(container.querySelectorAll('.fg-card').length).toBe(9);
  });

  it('navigates to firebase-setup subpage from overview section and affected feature notes', () => {
    const content = getFeaturesGuideContent('zh-TW');
    const overview = renderGuide({ locale: 'zh-TW' });
    fireEvent.click(screen.getByRole('button', { name: content.firebaseSectionCtaLabel }));
    expect(overview.onSelectFeature).toHaveBeenCalledWith('firebase-setup');
    overview.unmount();

    for (const id of ['team-ble', 'safety-ar'] as const) {
      const view = renderGuide({ locale: 'zh-TW', activeFeatureId: id });
      expect(view.container.querySelector('.fg-firebase-note-box')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: content.firebaseOpenSetupLabel }));
      expect(view.onSelectFeature).toHaveBeenCalledWith('firebase-setup');
      view.unmount();
    }
  });

  it('renders firebase-setup beginner guide sections and interactive RTDB URL generator', () => {
    const content = getFeaturesGuideContent('zh-TW');
    const item = content.features.find((f) => f.id === 'firebase-setup')!;
    const { container } = renderGuide({ locale: 'zh-TW', activeFeatureId: 'firebase-setup' });

    expect(container.querySelectorAll('.fg-guide-card').length).toBe(item.guideSections!.length);

    // Quota comparison toggle
    expect(screen.getByTestId('firebase-quota-summary')).toHaveTextContent('< 1 GB');
    fireEvent.click(screen.getByRole('button', { name: '公開共用（10,000+ 人）' }));
    expect(screen.getByTestId('firebase-quota-summary')).toHaveTextContent('> 800 GB');

    // Interactive RTDB URL generator
    const projectInput = screen.getByLabelText('Firebase 專案代號');
    fireEvent.change(projectInput, { target: { value: 'Niseko Team 2026' } });
    expect(screen.getByTestId('generated-rtdb-url')).toHaveTextContent(
      'https://niseko-team-2026-default-rtdb.asia-southeast1.firebasedatabase.app',
    );

    const regionSelect = screen.getByLabelText('資料庫區域');
    fireEvent.change(regionSelect, { target: { value: 'us-central1' } });
    expect(screen.getByTestId('generated-rtdb-url')).toHaveTextContent(
      'https://niseko-team-2026-default-rtdb.us-central1.firebasedatabase.app',
    );

    // Setup checklist counter
    expect(screen.getByTestId('firebase-checklist-count')).toHaveTextContent('0 / 5');
    fireEvent.click(container.querySelectorAll('.fg-demo-check-item input')[0]);
    expect(screen.getByTestId('firebase-checklist-count')).toHaveTextContent('1 / 5');
  });

  it('supports keyboard ArrowLeft / ArrowRight navigation between subpages', () => {
    const onSelectFeature = vi.fn();
    renderGuide({
      locale: 'zh-TW',
      activeFeatureId: 'terrain-analysis',
      onSelectFeature,
    });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(onSelectFeature).toHaveBeenCalledWith('route-navigation');
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(onSelectFeature).toHaveBeenCalledWith('3d-resort');
  });

  it('renders every feature subpage with platform badge, steps, and interactive demo', () => {
    const content = getFeaturesGuideContent('zh-TW');
    for (const id of FEATURE_IDS) {
      const item = content.features.find((f) => f.id === id)!;
      const { container, unmount } = renderGuide({ locale: 'zh-TW', activeFeatureId: id });
      expect(screen.getByRole('heading', { level: 1, name: item.title })).toBeInTheDocument();
      expect(container.querySelector('.fg-platform-badge')).toHaveTextContent(
        content.platformLabels[item.platform],
      );
      expect(container.querySelectorAll('.fg-step-item').length).toBe(item.steps.length);
      expect(container.querySelector('.fg-demo-stack')).toBeInTheDocument();
      unmount();
    }
  });

  it('navigates between overview and subpages and fires CTA handlers', () => {
    const { onSelectFeature, container } = renderGuide({ locale: 'zh-TW' });
    fireEvent.click(container.querySelectorAll('.fg-card')[0]);
    expect(onSelectFeature).toHaveBeenCalledWith('3d-resort');

    const { onOpenResort } = renderGuide({ locale: 'zh-TW', activeFeatureId: '3d-resort' });
    const resortCta = getFeaturesGuideContent('zh-TW').features.find((f) => f.id === '3d-resort')!.cta.label;
    fireEvent.click(screen.getByRole('button', { name: resortCta }));
    expect(onOpenResort).toHaveBeenCalledWith('niseko-united');

    const { onOpenExplore } = renderGuide({ locale: 'zh-TW', activeFeatureId: 'explore-planner' });
    const exploreCta = getFeaturesGuideContent('zh-TW').features.find((f) => f.id === 'explore-planner')!.cta.label;
    fireEvent.click(screen.getByRole('button', { name: exploreCta }));
    expect(onOpenExplore).toHaveBeenCalledTimes(1);

    const { onOpenDownload } = renderGuide({ locale: 'zh-TW', activeFeatureId: 'team-ble' });
    const dlCta = getFeaturesGuideContent('zh-TW').features.find((f) => f.id === 'team-ble')!.cta.label;
    fireEvent.click(screen.getByRole('button', { name: dlCta }));
    expect(onOpenDownload).toHaveBeenCalledTimes(1);
  });

  it('updates interactive mini-demos in response to user controls', () => {
    // Weather elevation demo
    const w = renderGuide({ locale: 'zh-TW', activeFeatureId: 'weather-forecast' });
    const grid = screen.getByTestId('weather-demo-grid');
    const topTemp = grid.querySelector('.fg-demo-weather-temp')?.textContent;
    fireEvent.click(screen.getByRole('button', { name: '山麓 320m' }));
    const baseTemp = grid.querySelector('.fg-demo-weather-temp')?.textContent;
    expect(baseTemp).not.toBe(topTemp);
    w.unmount();

    // BLE safety rope distance slider
    const b = renderGuide({ locale: 'zh-TW', activeFeatureId: 'team-ble' });
    const bleSlider = screen.getByLabelText('模擬隊友距離');
    expect(screen.getByTestId('ble-status-text')).toHaveTextContent('安全連線中');
    fireEvent.change(bleSlider, { target: { value: '95' } });
    expect(screen.getByTestId('ble-status-text')).toHaveTextContent('超距斷線告警！');
    b.unmount();

    // Last lift countdown slider
    const r = renderGuide({ locale: 'zh-TW', activeFeatureId: 'route-navigation' });
    const timeSlider = screen.getByLabelText('模擬目前時間');
    expect(screen.getByTestId('last-lift-remaining')).toHaveTextContent('35 min');
    fireEvent.change(timeSlider, { target: { value: String(15 * 60 + 55) } });
    expect(screen.getByTestId('last-lift-remaining')).toHaveTextContent('5 min');
    r.unmount();

    // Watch mode status banner
    const s = renderGuide({ locale: 'zh-TW', activeFeatureId: 'safety-ar' });
    fireEvent.click(screen.getByRole('button', { name: 'SOS' }));
    expect(screen.getByTestId('watch-demo-banner')).toHaveTextContent('緊急 SOS');
    s.unmount();

    // 3D resort layer toggles visibly mount/unmount SVG layers
    const d3 = renderGuide({ locale: 'zh-TW', activeFeatureId: '3d-resort' });
    expect(screen.getByTestId('demo-layer-pistes')).toBeInTheDocument();
    expect(screen.queryByTestId('demo-layer-trails')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '雪道' }));
    expect(screen.queryByTestId('demo-layer-pistes')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '登山步道' }));
    expect(screen.getByTestId('demo-layer-trails')).toBeInTheDocument();
    d3.unmount();

    // Relive triple-mode switcher to Season Heatmap and Wrapped Poster
    const rel = renderGuide({ locale: 'zh-TW', activeFeatureId: 'relive-season' });
    expect(screen.queryByTestId('relive-heatmap-view')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /雪季熱力圖/ }));
    expect(screen.getByTestId('relive-heatmap-view')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /年度海報/ }));
    expect(screen.getByTestId('relive-poster-view')).toBeInTheDocument();
    rel.unmount();
  });

  it('renders localized FAQ section with category filtering, accordion toggling, expand/collapse all, and related-feature navigation', () => {
    for (const locale of ['zh-TW', 'ja', 'en', 'fr'] as SupportedLocale[]) {
      const content = getFeaturesGuideContent(locale);
      const { container, unmount } = renderGuide({ locale });
      expect(container.querySelector('.fg-faq-section')).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 2, name: content.faqTitle })).toBeInTheDocument();
      expect(container.querySelectorAll('.fg-faq-item').length).toBe(23);
      unmount();
    }

    const content = getFeaturesGuideContent('zh-TW');
    const { container, onSelectFeature } = renderGuide({ locale: 'zh-TW' });
    const triggers = container.querySelectorAll('.fg-faq-trigger');
    expect(triggers[0]).toHaveAttribute('aria-expanded', 'false');
    expect(container.querySelectorAll('.fg-faq-body').length).toBe(0);

    // Toggle individual item
    fireEvent.click(triggers[0]);
    expect(triggers[0]).toHaveAttribute('aria-expanded', 'true');
    expect(container.querySelectorAll('.fg-faq-body').length).toBe(1);

    // Filter by category (firebase: 4 items)
    fireEvent.click(screen.getByRole('button', { name: content.faqCategoryLabels.firebase }));
    expect(container.querySelectorAll('.fg-faq-item').length).toBe(4);

    // Expand all visible items and verify related-feature link navigates
    fireEvent.click(screen.getByRole('button', { name: content.faqExpandAllLabel }));
    expect(container.querySelectorAll('.fg-faq-body').length).toBe(4);
    fireEvent.click(screen.getAllByRole('button', { name: '查看「進階設定 - Firebase 連線」教學 →' })[0]);
    expect(onSelectFeature).toHaveBeenCalledWith('firebase-setup');

    // Collapse all visible items
    fireEvent.click(screen.getByRole('button', { name: content.faqCollapseAllLabel }));
    expect(container.querySelectorAll('.fg-faq-body').length).toBe(0);

    // Restore all categories
    fireEvent.click(screen.getByRole('button', { name: content.faqCategoryLabels.all }));
    expect(container.querySelectorAll('.fg-faq-item').length).toBe(23);
  });

  it('renders localized bug report and feature request mailto buttons targeting projectanalyzer0321@gmail.com', () => {
    for (const locale of ['zh-TW', 'ja', 'en', 'fr'] as SupportedLocale[]) {
      const content = getFeaturesGuideContent(locale);
      const { container, unmount } = renderGuide({ locale });
      expect(container.querySelector('.fg-feedback-section')).toBeInTheDocument();
      const bugLink = screen.getByRole('link', { name: content.feedbackBugLabel });
      const featureLink = screen.getByRole('link', { name: content.feedbackFeatureLabel });
      for (const link of [bugLink, featureLink]) {
        const href = link.getAttribute('href') ?? '';
        expect(href.startsWith('mailto:projectanalyzer0321@gmail.com?subject=')).toBe(true);
        expect(href).toContain('&body=');
      }
      unmount();
    }
  });
});
