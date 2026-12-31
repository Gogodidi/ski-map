import { useEffect, useMemo, useState } from 'react';
import {
  getFeaturesGuideContent,
  type FaqCategory,
  type FeatureGuideItem,
  type FeatureId,
} from '../data/featuresGuideData.ts';
import { FeatureDemoWidget } from './FeatureDemoWidgets.tsx';
import type { SupportedLocale } from './locales.ts';
import './featuresGuide.css';

export interface FeaturesGuidePageProps {
  locale: SupportedLocale;
  activeFeatureId: FeatureId | null;
  onSelectFeature: (id: FeatureId | null) => void;
  onOpenResort: (resortId: string) => void;
  onOpenExplore: () => void;
  onOpenDownload: () => void;
}

type PlatformFilter = 'all' | 'web' | 'app' | 'app-only';

const FAQ_CATEGORIES: readonly ('all' | FaqCategory)[] = ['all', 'legal', 'firebase', 'usage', 'privacy'];

const FEEDBACK_EMAIL = 'projectanalyzer0321@gmail.com';

function buildMailtoHref(subject: string, body: string): string {
  return `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function matchesFilter(item: FeatureGuideItem, filter: PlatformFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'app-only') return item.platform === 'app';
  if (filter === 'web') return item.platform === 'both' || item.platform === 'web' || item.platform === 'hybrid';
  return item.platform === 'both' || item.platform === 'app' || item.platform === 'hybrid';
}

function matchesQuery(item: FeatureGuideItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const guideText = (item.guideSections ?? []).flatMap((sec) => [
    sec.badge,
    sec.title,
    sec.lead ?? '',
    sec.callout ?? '',
    ...(sec.bullets ?? []),
    ...(sec.steps ?? []).map((s) => `${s.title} ${s.detail} ${s.code ?? ''}`),
  ]);
  const haystack = [
    item.title,
    item.shortTitle,
    item.tagline,
    item.summary,
    item.platformNote,
    item.firebaseNote ?? '',
    ...item.highlights,
    ...item.steps.map((s) => `${s.title} ${s.detail}`),
    ...guideText,
  ]
    .join(' ')
    .toLowerCase();
  if (/^[a-z0-9]{2,4}$/.test(q)) {
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`).test(haystack);
  }
  return haystack.includes(q);
}

export function FeaturesGuidePage({
  locale,
  activeFeatureId,
  onSelectFeature,
  onOpenResort,
  onOpenExplore,
  onOpenDownload,
}: FeaturesGuidePageProps) {
  const content = useMemo(() => getFeaturesGuideContent(locale), [locale]);
  const [filter, setFilter] = useState<PlatformFilter>('all');
  const [query, setQuery] = useState('');
  const [faqCategory, setFaqCategory] = useState<'all' | FaqCategory>('all');
  const [openFaqIds, setOpenFaqIds] = useState<Record<string, boolean>>({});
  const [copiedEmail, setCopiedEmail] = useState(false);

  const handleCopyEmail = () => {
    const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
    if (clipboard?.writeText) {
      clipboard.writeText(FEEDBACK_EMAIL).catch(() => {});
    }
    setCopiedEmail(true);
    window.setTimeout(() => setCopiedEmail(false), 2000);
  };

  const visibleFaqItems = useMemo(
    () =>
      faqCategory === 'all'
        ? content.faqItems
        : content.faqItems.filter((item) => item.category === faqCategory),
    [content.faqItems, faqCategory],
  );

  const allVisibleFaqsOpen =
    visibleFaqItems.length > 0 && visibleFaqItems.every((item) => openFaqIds[item.id]);

  const toggleFaqItem = (id: string) => {
    setOpenFaqIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleAllVisibleFaqs = () => {
    setOpenFaqIds((prev) => {
      const next = { ...prev };
      const shouldOpen = !allVisibleFaqsOpen;
      for (const item of visibleFaqItems) {
        next[item.id] = shouldOpen;
      }
      return next;
    });
  };

  const activeIndex = activeFeatureId
    ? content.features.findIndex((f) => f.id === activeFeatureId)
    : -1;
  const activeFeature = activeIndex >= 0 ? content.features[activeIndex] : null;
  const prevFeature = activeIndex > 0 ? content.features[activeIndex - 1] : null;
  const nextFeature =
    activeIndex >= 0 && activeIndex < content.features.length - 1
      ? content.features[activeIndex + 1]
      : null;

  useEffect(() => {
    if (!activeFeature) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (e.key === 'ArrowLeft' && prevFeature) {
        e.preventDefault();
        onSelectFeature(prevFeature.id);
      } else if (e.key === 'ArrowRight' && nextFeature) {
        e.preventDefault();
        onSelectFeature(nextFeature.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeFeature, prevFeature, nextFeature, onSelectFeature]);

  const visibleFeatures = useMemo(
    () =>
      content.features.filter(
        (f) => f.id !== 'firebase-setup' && matchesFilter(f, filter) && matchesQuery(f, query),
      ),
    [content.features, filter, query],
  );

  const handleCta = (item: FeatureGuideItem) => {
    if (item.cta.action === 'resort' && item.cta.resortId) {
      onOpenResort(item.cta.resortId);
    } else if (item.cta.action === 'explore') {
      onOpenExplore();
    } else {
      onOpenDownload();
    }
  };

  return (
    <div className="fg-page">
      {/* Subpage switcher bar */}
      <div className="fg-subnav-wrap">
        <nav className="fg-subnav" aria-label={content.heroTitle}>
          <button
            type="button"
            className={`fg-subnav-tab ${!activeFeature ? 'is-active' : ''}`}
            aria-current={!activeFeature ? 'page' : undefined}
            onClick={() => onSelectFeature(null)}
          >
            {content.overviewTab}
          </button>
          {content.features.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`fg-subnav-tab ${activeFeature?.id === f.id ? 'is-active' : ''}`}
              aria-current={activeFeature?.id === f.id ? 'page' : undefined}
              onClick={() => onSelectFeature(f.id)}
            >
              <span aria-hidden="true">{f.icon}</span>
              <span>{f.shortTitle}</span>
            </button>
          ))}
        </nav>
      </div>

      <div className="fg-container">
        {!activeFeature ? (
          <>
            <header className="fg-hero">
              <p className="fg-eyebrow">{content.heroEyebrow}</p>
              <h1 className="fg-title">{content.heroTitle}</h1>
              <p className="fg-subtitle">{content.heroSubtitle}</p>

              <div className="fg-toolbar">
                <div className="fg-filter-bar" role="group" aria-label="Platform filter">
                  <button
                    type="button"
                    className={`fg-filter-pill ${filter === 'all' ? 'is-active' : ''}`}
                    aria-pressed={filter === 'all'}
                    onClick={() => setFilter('all')}
                  >
                    {content.filterAll}
                  </button>
                  <button
                    type="button"
                    className={`fg-filter-pill ${filter === 'web' ? 'is-active' : ''}`}
                    aria-pressed={filter === 'web'}
                    onClick={() => setFilter('web')}
                  >
                    {content.filterWeb}
                  </button>
                  <button
                    type="button"
                    className={`fg-filter-pill ${filter === 'app' ? 'is-active' : ''}`}
                    aria-pressed={filter === 'app'}
                    onClick={() => setFilter('app')}
                  >
                    {content.filterApp}
                  </button>
                  <button
                    type="button"
                    className={`fg-filter-pill ${filter === 'app-only' ? 'is-active' : ''}`}
                    aria-pressed={filter === 'app-only'}
                    onClick={() => setFilter('app-only')}
                  >
                    {content.filterAppOnly}
                  </button>
                </div>

                <input
                  type="search"
                  className="fg-search-input"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={content.searchPlaceholder}
                  aria-label={content.searchPlaceholder}
                />
              </div>
            </header>

            {visibleFeatures.length > 0 ? (
              <div className="fg-grid">
                {visibleFeatures.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="fg-card"
                    onClick={() => onSelectFeature(item.id)}
                  >
                    <div className="fg-card-top">
                      <span className="fg-card-icon" aria-hidden="true">
                        {item.icon}
                      </span>
                      <div className="fg-card-badges">
                        <span className={`fg-platform-badge is-${item.platform}`}>
                          {content.platformLabels[item.platform]}
                        </span>
                        {item.firebaseDependency !== 'none' && (
                          <span className={`fg-firebase-badge is-${item.firebaseDependency}`}>
                            🔥 {content.firebaseLabels[item.firebaseDependency]}
                          </span>
                        )}
                      </div>
                    </div>
                    <h2 className="fg-card-title">{item.title}</h2>
                    <p className="fg-card-tagline">{item.tagline}</p>
                    <div className="fg-tag-row">
                      {item.highlights.map((tag) => (
                        <span key={tag} className="fg-tag">
                          {tag}
                        </span>
                      ))}
                    </div>
                    <span className="fg-card-link">{content.openSubpageLabel}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="fg-empty" role="status">
                <p>{content.searchEmpty.replace('{{query}}', query.trim())}</p>
                <button
                  type="button"
                  className="fg-filter-pill is-active"
                  onClick={() => {
                    setFilter('all');
                    setQuery('');
                  }}
                >
                  {content.resetFiltersLabel}
                </button>
              </div>
            )}

            <section className="fg-firebase-section" aria-labelledby="fg-firebase-heading">
              <div className="fg-firebase-head">
                <div>
                  <h2 id="fg-firebase-heading" className="fg-firebase-title">
                    🔥 {content.firebaseSectionTitle}
                  </h2>
                  <p className="fg-firebase-sub">{content.firebaseSectionSubtitle}</p>
                </div>
                <button
                  type="button"
                  className="fg-firebase-cta"
                  onClick={() => onSelectFeature('firebase-setup')}
                >
                  {content.firebaseSectionCtaLabel}
                </button>
              </div>
              <div className="fg-firebase-grid">
                {content.firebaseAffectedItems.map((entry) => (
                  <div key={entry.featureId} className="fg-firebase-item">
                    <button
                      type="button"
                      className="fg-firebase-item-title"
                      onClick={() => onSelectFeature(entry.featureId)}
                    >
                      <span aria-hidden="true">{entry.icon}</span>
                      <span>{entry.title}</span>
                    </button>
                    <dl className="fg-firebase-dl">
                      <div>
                        <dt>{content.firebaseRequiresLabel}</dt>
                        <dd>{entry.requires}</dd>
                      </div>
                      <div>
                        <dt className="is-warn">{content.firebaseWithoutLabel}</dt>
                        <dd>{entry.withoutFirebase}</dd>
                      </div>
                      <div>
                        <dt className="is-ok">{content.firebaseStillWorksLabel}</dt>
                        <dd>{entry.stillWorks}</dd>
                      </div>
                    </dl>
                  </div>
                ))}
              </div>
            </section>

            <section className="fg-matrix-section" aria-labelledby="fg-matrix-heading">
              <h2 id="fg-matrix-heading" className="fg-matrix-title">
                {content.matrixTitle}
              </h2>
              <p className="fg-matrix-sub">{content.matrixSubtitle}</p>
              <div className="fg-table-wrap">
                <table className="fg-table">
                  <thead>
                    <tr>
                      <th>{content.matrixColFeature}</th>
                      <th>{content.matrixColWeb}</th>
                      <th>{content.matrixColApp}</th>
                      <th>{content.matrixColFirebase}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {content.matrixRows.map((row) => (
                      <tr key={row.featureId}>
                        <td>
                          <button
                            type="button"
                            className="fg-table-link"
                            onClick={() => onSelectFeature(row.featureId)}
                          >
                            {row.label}
                          </button>
                        </td>
                        <td>{row.web}</td>
                        <td>{row.app}</td>
                        <td>{row.firebase}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="fg-faq-section" id="fg-faq" aria-labelledby="fg-faq-heading">
              <div className="fg-faq-head">
                <div>
                  <h2 id="fg-faq-heading" className="fg-faq-title">
                    {content.faqTitle}
                  </h2>
                  <p className="fg-faq-sub">{content.faqSubtitle}</p>
                </div>
                <button
                  type="button"
                  className="fg-faq-toggle-all"
                  onClick={toggleAllVisibleFaqs}
                >
                  {allVisibleFaqsOpen ? content.faqCollapseAllLabel : content.faqExpandAllLabel}
                </button>
              </div>

              <div className="fg-faq-toolbar">
                <div className="fg-faq-filters" role="group" aria-label={content.faqTitle}>
                  {FAQ_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`fg-filter-pill ${faqCategory === cat ? 'is-active' : ''}`}
                      aria-pressed={faqCategory === cat}
                      onClick={() => setFaqCategory(cat)}
                    >
                      {content.faqCategoryLabels[cat]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="fg-faq-list">
                {visibleFaqItems.map((item) => {
                  const isOpen = Boolean(openFaqIds[item.id]);
                  const panelId = `fg-faq-panel-${item.id}`;
                  return (
                    <div
                      key={item.id}
                      className={`fg-faq-item ${isOpen ? 'is-open' : ''}`}
                    >
                      <button
                        type="button"
                        className="fg-faq-trigger"
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        onClick={() => toggleFaqItem(item.id)}
                      >
                        <span className="fg-faq-q-wrap">
                          <span className={`fg-faq-cat-badge is-${item.category}`}>
                            {content.faqCategoryLabels[item.category]}
                          </span>
                          <span className="fg-faq-question">{item.question}</span>
                        </span>
                        <span className="fg-faq-chevron" aria-hidden="true">
                          {isOpen ? '−' : '+'}
                        </span>
                      </button>

                      {isOpen && (
                        <div id={panelId} className="fg-faq-body">
                          {item.answer.map((para) => (
                            <p key={para}>{para}</p>
                          ))}
                          {item.bullets && item.bullets.length > 0 && (
                            <ul className="fg-faq-bullets">
                              {item.bullets.map((bullet) => (
                                <li key={bullet}>{bullet}</li>
                              ))}
                            </ul>
                          )}
                          {item.relatedFeatureId && item.relatedFeatureLabel && (
                            <button
                              type="button"
                              className="fg-inline-link-btn"
                              onClick={() => onSelectFeature(item.relatedFeatureId!)}
                            >
                              {item.relatedFeatureLabel}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="fg-feedback-section" aria-labelledby="fg-feedback-heading">
              <div className="fg-feedback-copy">
                <h2 id="fg-feedback-heading" className="fg-feedback-title">
                  {content.feedbackTitle}
                </h2>
                <p className="fg-feedback-sub">{content.feedbackSubtitle}</p>
                <div className="fg-feedback-email-row">
                  <span>{content.feedbackEmailHint}</span>
                  <code>{FEEDBACK_EMAIL}</code>
                  <button
                    type="button"
                    className="fg-feedback-copy-btn"
                    onClick={handleCopyEmail}
                  >
                    {copiedEmail ? content.feedbackCopiedLabel : content.feedbackCopyEmailLabel}
                  </button>
                </div>
              </div>
              <div className="fg-feedback-actions">
                <a
                  className="fg-feedback-btn is-bug"
                  href={buildMailtoHref(content.feedbackBugSubject, content.feedbackBugBody)}
                >
                  {content.feedbackBugLabel}
                </a>
                <a
                  className="fg-feedback-btn is-feature"
                  href={buildMailtoHref(content.feedbackFeatureSubject, content.feedbackFeatureBody)}
                >
                  {content.feedbackFeatureLabel}
                </a>
              </div>
            </section>
          </>
        ) : (
          <article className="fg-detail">
            <div className="fg-detail-topbar">
              <button
                type="button"
                className="fg-back-btn"
                onClick={() => onSelectFeature(null)}
              >
                {content.backToOverviewLabel}
              </button>
              <span className="fg-step-counter" aria-label="Feature position">
                {activeIndex + 1} / {content.features.length}
              </span>
            </div>

            <header className="fg-detail-header">
              <div className="fg-detail-title-row">
                <span className="fg-detail-icon" aria-hidden="true">
                  {activeFeature.icon}
                </span>
                <h1 className="fg-detail-title">{activeFeature.title}</h1>
                <span className={`fg-platform-badge is-${activeFeature.platform}`}>
                  {content.platformLabels[activeFeature.platform]}
                </span>
                {activeFeature.firebaseDependency !== 'none' && (
                  <span className={`fg-firebase-badge is-${activeFeature.firebaseDependency}`}>
                    🔥 {content.firebaseLabels[activeFeature.firebaseDependency]}
                  </span>
                )}
              </div>
              <p className="fg-detail-summary">{activeFeature.summary}</p>
              <div className="fg-platform-box">
                <strong>{content.platformAvailabilityTitle}</strong>
                <span>{activeFeature.platformNote}</span>
              </div>
              {activeFeature.firebaseNote && (
                <div className="fg-firebase-note-box" role="note">
                  <strong>🔥 {content.firebaseRequirementTitle}</strong>
                  <p>{activeFeature.firebaseNote}</p>
                  {activeFeature.id !== 'firebase-setup' && (
                    <button
                      type="button"
                      className="fg-inline-link-btn"
                      onClick={() => onSelectFeature('firebase-setup')}
                    >
                      {content.firebaseOpenSetupLabel}
                    </button>
                  )}
                </div>
              )}
            </header>

            <div className="fg-detail-layout">
              <section className="fg-panel" aria-labelledby="fg-steps-heading">
                <h2 id="fg-steps-heading" className="fg-panel-title">
                  {content.usageStepsTitle}
                </h2>
                <ol className="fg-steps">
                  {activeFeature.steps.map((step, i) => (
                    <li key={step.title} className="fg-step-item">
                      <span className="fg-step-num" aria-hidden="true">
                        {i + 1}
                      </span>
                      <div>
                        <div className="fg-step-title">{step.title}</div>
                        <div className="fg-step-detail">{step.detail}</div>
                      </div>
                    </li>
                  ))}
                </ol>

                <div className="fg-tips-box">
                  <div className="fg-tips-title">{content.tipsTitle}</div>
                  <ul className="fg-tips-list">
                    {activeFeature.tips.map((tip) => (
                      <li key={tip}>{tip}</li>
                    ))}
                  </ul>
                </div>
              </section>

              <section className="fg-panel" aria-labelledby="fg-demo-heading">
                <h2 id="fg-demo-heading" className="fg-panel-title">
                  <span>{content.demoTitle}</span>
                  <span className="fg-demo-badge">{content.demoBadge}</span>
                </h2>
                <FeatureDemoWidget featureId={activeFeature.id} locale={locale} />
                <button
                  type="button"
                  className="fg-cta-btn"
                  onClick={() => handleCta(activeFeature)}
                >
                  {activeFeature.cta.label}
                </button>
              </section>
            </div>

            {activeFeature.guideSections && activeFeature.guideSections.length > 0 && (
              <section className="fg-guide-sections" aria-label={activeFeature.title}>
                {activeFeature.guideSections.map((sec) => (
                  <div key={sec.id} id={sec.id} className="fg-guide-card">
                    <div className="fg-guide-card-head">
                      <span className="fg-guide-badge">{sec.badge}</span>
                      <h2 className="fg-guide-title">{sec.title}</h2>
                    </div>
                    {sec.lead && <p className="fg-guide-lead">{sec.lead}</p>}
                    {sec.bullets && sec.bullets.length > 0 && (
                      <ul className="fg-guide-bullets">
                        {sec.bullets.map((bullet) => (
                          <li key={bullet}>{bullet}</li>
                        ))}
                      </ul>
                    )}
                    {sec.steps && sec.steps.length > 0 && (
                      <ol className="fg-guide-substeps">
                        {sec.steps.map((sub, idx) => (
                          <li key={sub.title} className="fg-guide-substep">
                            <span className="fg-guide-subnum" aria-hidden="true">
                              {idx + 1}
                            </span>
                            <div className="fg-guide-subbody">
                              <div className="fg-guide-subtitle">{sub.title}</div>
                              <div className="fg-guide-subdetail">{sub.detail}</div>
                              {sub.code && <pre className="fg-guide-code">{sub.code}</pre>}
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                    {sec.callout && <div className="fg-guide-callout">{sec.callout}</div>}
                  </div>
                ))}
              </section>
            )}

            <nav className="fg-pager" aria-label="Feature pagination">
              <div>
                {prevFeature && (
                  <button
                    type="button"
                    className="fg-pager-btn"
                    onClick={() => onSelectFeature(prevFeature.id)}
                  >
                    {content.prevFeatureLabel}：{prevFeature.shortTitle}
                  </button>
                )}
              </div>
              <span className="fg-kbd-hint">{content.keyboardHint}</span>
              <div>
                {nextFeature && (
                  <button
                    type="button"
                    className="fg-pager-btn"
                    onClick={() => onSelectFeature(nextFeature.id)}
                  >
                    {nextFeature.shortTitle} · {content.nextFeatureLabel}
                  </button>
                )}
              </div>
            </nav>
          </article>
        )}
      </div>
    </div>
  );
}
