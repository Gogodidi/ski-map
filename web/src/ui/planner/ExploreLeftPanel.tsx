import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { HelpButton } from '../help/HelpCard.tsx';

export type ExploreLeftTab = 'plan' | 'heatmap';
export type ExploreMobileSheet = 'fold' | 'summary' | 'expand';

export function ChevronIcon({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.65}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d="m8 4 8 8-8 8" />
    </svg>
  );
}

export function RouteIcon({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.65}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d="M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M21 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M9 18h8a3 3 0 0 0 0-6H7a3 3 0 0 1 0-6h8" />
    </svg>
  );
}

interface ExploreLeftPanelProps {
  mobile: boolean;
  open: boolean;
  onOpen: (open: boolean) => void;
  sheet: ExploreMobileSheet;
  onSheet: (sheet: ExploreMobileSheet) => void;
  tab: ExploreLeftTab;
  onTab: (tab: ExploreLeftTab) => void;
  title: string;
  planLabel: string;
  heatmapLabel: string;
  foldLabel: string;
  unfoldLabel: string;
  hidden?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}

const SHEET_STATES: ExploreMobileSheet[] = ['fold', 'summary', 'expand'];

export function ExploreLeftPanel({
  mobile,
  open,
  onOpen,
  sheet,
  onSheet,
  tab,
  onTab,
  title,
  planLabel,
  heatmapLabel,
  foldLabel,
  unfoldLabel,
  hidden = false,
  footer,
  children,
}: ExploreLeftPanelProps) {
  const bodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [tab]);

  const help = <HelpButton topic={tab === 'heatmap' ? 'heatmap' : 'explore'} />;
  const tabBar = (
    <div
      role="tablist"
      aria-label={`${planLabel}、${heatmapLabel}`}
      className="planner-left-tabs"
    >
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'plan'}
        onClick={() => onTab('plan')}
        className={`planner-left-tab${tab === 'plan' ? ' is-active' : ''}`}
      >
        {planLabel}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'heatmap'}
        onClick={() => onTab('heatmap')}
        className={`planner-left-tab${tab === 'heatmap' ? ' is-active' : ''}`}
      >
        {heatmapLabel}
      </button>
    </div>
  );

  if (mobile) {
    return (
      <ExploreMobileSheetView
        sheet={sheet}
        onSheet={onSheet}
        hidden={hidden}
        bodyRef={bodyRef}
        title={title}
        foldLabel={foldLabel}
        unfoldLabel={unfoldLabel}
        help={help}
        tabs={tabBar}
        footer={footer}
      >
        {children}
      </ExploreMobileSheetView>
    );
  }

  if (!open) return null;

  return (
    <section
      className={`planner-left-panel${hidden ? ' is-hidden' : ''}`}
      aria-label={title}
    >
      <div className="planner-left-head">
        <h1 className="planner-left-title">{title}</h1>
        {help}
        <button
          type="button"
          aria-label={foldLabel}
          title={foldLabel}
          aria-expanded={true}
          onClick={() => onOpen(false)}
          className="planner-left-fold-btn"
        >
          <ChevronIcon size={18} className="is-left" />
        </button>
      </div>
      <div className="planner-left-tabs-wrap">{tabBar}</div>
      <div ref={bodyRef} className="planner-left-body">
        {children}
      </div>
      {footer && <div className="planner-left-footer">{footer}</div>}
    </section>
  );
}

interface ExploreMobileSheetViewProps {
  sheet: ExploreMobileSheet;
  onSheet: (sheet: ExploreMobileSheet) => void;
  hidden: boolean;
  bodyRef: React.RefObject<HTMLDivElement>;
  title: string;
  foldLabel: string;
  unfoldLabel: string;
  help: ReactNode;
  tabs: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}

function ExploreMobileSheetView({
  sheet,
  onSheet,
  hidden,
  bodyRef,
  title,
  foldLabel,
  unfoldLabel,
  help,
  tabs,
  footer,
  children,
}: ExploreMobileSheetViewProps) {
  const sheetRef = useRef<HTMLElement | null>(null);
  const dragHeadRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    y: number;
    id: number;
    from: number;
    at: number | null;
  } | null>(null);
  const foldedHeightRef = useRef<number>(36);

  const [containerHeight, setContainerHeight] = useState<number>(0);
  const [dragging, setDragging] = useState<boolean>(false);
  const [handleActive, setHandleActive] = useState<boolean>(false);

  const isFolded = sheet === 'fold' && !dragging;

  useEffect(() => {
    if (!handleActive) return;
    const onDocPointerDown = (e: globalThis.PointerEvent) => {
      if (!sheetRef.current?.contains(e.target as Node)) {
        setHandleActive(false);
      }
    };
    document.addEventListener('pointerdown', onDocPointerDown);
    return () => document.removeEventListener('pointerdown', onDocPointerDown);
  }, [handleActive]);

  useLayoutEffect(() => {
    if (sheet === 'summary') {
      bodyRef.current?.scrollTo({ top: 0 });
    }
  }, [sheet, bodyRef]);

  useLayoutEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    const measure = () => {
      setContainerHeight(el.parentElement?.clientHeight ?? 0);
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (el.parentElement) ro.observe(el.parentElement);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (isFolded && dragHeadRef.current) {
      foldedHeightRef.current = dragHeadRef.current.offsetHeight;
    }
  }, [isFolded]);

  const snapHeights: Record<ExploreMobileSheet, number> = {
    fold: foldedHeightRef.current,
    summary: containerHeight * 0.45,
    expand: containerHeight * 0.8,
  };

  const toTranslate = (heightExpr: string) => `translateY(calc(100% - ${heightExpr}))`;
  const sheetTransform = (state: ExploreMobileSheet) =>
    state === 'fold'
      ? // The handle and, whole, the first row of tools under it.
        toTranslate('calc(46px + max(4px, env(safe-area-inset-bottom)))')
      : toTranslate(`${snapHeights[state]}px`);

  const currentSnapHeight = snapHeights[sheet];

  const finishDrag = (at: number, deltaY: number) => {
    let next = SHEET_STATES.reduce((best, candidate) =>
      Math.abs(snapHeights[candidate] - at) < Math.abs(snapHeights[best] - at)
        ? candidate
        : best,
    );
    const currentIdx = SHEET_STATES.indexOf(sheet);
    if (next === sheet && Math.abs(deltaY) > 40) {
      next = SHEET_STATES[Math.max(0, Math.min(2, currentIdx + (deltaY > 0 ? 1 : -1)))];
    }
    const el = sheetRef.current;
    if (el) {
      el.style.transition = '';
      el.style.transform = sheetTransform(next);
    }
    onSheet(next);
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const el = sheetRef.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    const from = parent.getBoundingClientRect().bottom - el.getBoundingClientRect().top;
    dragStateRef.current = { y: e.clientY, id: e.pointerId, from, at: null };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    const el = sheetRef.current;
    if (!drag || drag.id !== e.pointerId || !el) return;
    const deltaY = drag.y - e.clientY;
    if (drag.at === null && Math.abs(deltaY) < 4) return;
    if (drag.at === null) {
      setHandleActive(true);
      setDragging(true);
      el.style.transition = 'none';
    }
    drag.at = Math.max(snapHeights.fold, Math.min(snapHeights.expand, drag.from + deltaY));
    el.style.transform = toTranslate(`${drag.at}px`);
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    dragStateRef.current = null;
    if (!drag || drag.id !== e.pointerId || drag.at === null) return;
    setDragging(false);
    finishDrag(drag.at, drag.y - e.clientY);
  };

  const handlePointerCancel = () => {
    const drag = dragStateRef.current;
    dragStateRef.current = null;
    if (drag && drag.at !== null) {
      setDragging(false);
      const el = sheetRef.current;
      if (el) {
        el.style.transition = '';
        el.style.transform = sheetTransform(sheet);
      }
    }
  };

  return (
    <section
      ref={sheetRef}
      style={{ transform: sheetTransform(sheet) }}
      className={`planner-mobile-sheet${hidden ? ' is-hidden' : ''}`}
      aria-label={title}
    >
      <div
        ref={dragHeadRef}
        className={`planner-mobile-sheet-drag${isFolded ? ' is-folded' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
      >
        <div
          className={`planner-mobile-sheet-handle${handleActive ? ' is-active' : ''}`}
          onPointerDown={() => setHandleActive(true)}
        >
          <span aria-hidden="true" className="planner-mobile-sheet-pill" />
          <button
            type="button"
            aria-label={isFolded ? unfoldLabel : foldLabel}
            aria-expanded={!isFolded}
            onClick={() => onSheet(isFolded ? 'expand' : 'fold')}
            className="planner-mobile-sheet-toggle"
          >
            <ChevronIcon size={18} className={isFolded ? 'is-up' : 'is-down'} />
          </button>
        </div>

        {!isFolded && (
          <div className="planner-mobile-sheet-head">
            <h1 className="planner-left-title is-mobile">{title}</h1>
            {help}
          </div>
        )}
        {!isFolded && <div className="planner-mobile-sheet-tabs">{tabs}</div>}
      </div>

      <div
        ref={bodyRef}
        hidden={isFolded}
        style={{
          paddingBottom: footer
            ? '18px'
            : `calc(max(18px, env(safe-area-inset-bottom)) + ${Math.max(0, snapHeights.expand - currentSnapHeight)}px)`,
        }}
        className="planner-mobile-sheet-body"
      >
        {children}
      </div>
      {!isFolded && footer && (
        <div
          className="planner-left-footer is-mobile"
          style={{
            paddingBottom: `calc(max(12px, env(safe-area-inset-bottom)) + ${Math.max(0, snapHeights.expand - currentSnapHeight)}px)`,
          }}
        >
          {footer}
        </div>
      )}
    </section>
  );
}
