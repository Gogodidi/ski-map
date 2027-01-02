import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  BedDouble,
  Binoculars,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Flag,
  Flame,
  ListOrdered,
  Mountain,
  Route,
  Utensils,
} from 'lucide-react';
import { cx } from '../../cx.ts';
import { useFormat } from '../../i18n.tsx';
import type { Resort3dMessages } from '../../locales.ts';
import { formatUpdatedTime, type ResortForecastController } from '../../ResortForecast.tsx';
import { formatMinutesHHmm } from '../../../planner/lastLift.ts';
import type { LastLiftController } from '../LastLiftPanel.tsx';
import { HelpButton } from '../../help/HelpCard.tsx';
import type { DrawerPage, PanelTab, SheetSnap } from './resortViewTypes.ts';

/** Help card of each tab; the others explain the map as a whole. */
const TAB_HELP: Partial<Record<PanelTab, string>> = {
  snow: 'snow',
  forecast: 'forecast',
  lastLift: 'last-lift',
  route: 'route',
  pistes: 'pistes',
  lifts: 'lifts',
  day: 'my-route',
};
/** Help card of a page that has another name than its card. */
const PAGE_HELP: Partial<Record<DrawerPage, string>> = { meet: 'meetup' };
const MAP_HELP = [...Object.values(TAB_HELP), 'stay', 'dining', 'layers', 'analysis', 'heatmap'];

/** Height of the title row: what stays visible when the drawer is folded. */
export const DRAWER_HEAD_PX = 50;
const TAB_ROW_PX = 56;
/** Map left visible above the fully open drawer, below the status bar. */
const EXPANDED_TOP_GAP_PX = 72;
/** A page with switches stays low enough to watch the map react. */
const PAGE_MAX_FRACTION = 0.6;
/** A phone on its side: the keyboard leaves about 120 px, so while typing the card keeps only the field and what it finds. */
const SHORT_PX = 500;
/** A small phone upright: filters and opening counts give way to the first results while typing. */
const SMALL_PX = 700;
const TYPING_TOP_PX = 4;
/** Less than this coming back is a suggestion bar or a toolbar, not the keyboard. */
const KEYBOARD_MIN_PX = 100;

export interface MapDrawerProps {
  m: Resort3dMessages;
  /** 'bottom' is the phone drawer; 'side' is the floating card for landscape, tablets and desktop. */
  layout: 'bottom' | 'side';
  sheet: SheetSnap;
  onSheet: (snap: SheetSnap) => void;
  hidden: boolean;
  title: string;
  status?: string | null;
  tabs: Array<{ id: PanelTab; label: string }>;
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  page: { id: DrawerPage; title: string; onReset?: () => void; content: ReactNode } | null;
  onPageDone: () => void;
  /** Shown when the drawer is half open. */
  peek: ReactNode;
  /** Shown under the tabs when the drawer is fully open. */
  children: ReactNode;
  footerRef: (el: HTMLDivElement | null) => void;
  panelRef: RefObject<HTMLElement | null>;
  containerHeight: number;
  safeTop: number;
  safeBottom: number;
  /** Top edge of the side card. */
  sideTop: number;
  /** Visible height whenever the drawer rests anywhere but fully open. */
  onRest: (height: number) => void;
}

const isTextField = (target: EventTarget) =>
  target instanceof HTMLTextAreaElement ||
  (target instanceof HTMLInputElement && ['text', 'search'].includes(target.type));

/**
 * The phone's keyboard covers the lower half of the map without telling the page. While someone types in the
 * drawer, it opens fully with the field at its top, so the field and what it finds stay in view.
 */
function useTyping(pageId: string, containerHeight: number) {
  const [field, setField] = useState<HTMLElement | null>(null);
  const timerRef = useRef(0);
  const typing = field !== null;

  useEffect(() => () => window.clearTimeout(timerRef.current), []);
  useEffect(() => setField(null), [pageId]);
  useLayoutEffect(() => {
    const scroller = field?.closest('.md-scroll, .md-body');
    if (!scroller || !field) return;
    scroller.scrollTop += field.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 8;
  }, [field]);

  // Android's Back closes the keyboard but leaves the field focused; the room coming back is the only sign
  useEffect(() => {
    const view = window.visualViewport;
    if (!field || !view) return;
    let width = view.width * view.scale;
    let lowest = view.height * view.scale;
    const onResize = () => {
      const height = view.height * view.scale;
      if (Math.abs(view.width * view.scale - width) > 1) {
        width = view.width * view.scale;
        lowest = height;
      }
      lowest = Math.min(lowest, height);
      if (height - lowest > KEYBOARD_MIN_PX) field.blur();
    };
    view.addEventListener('resize', onResize);
    return () => view.removeEventListener('resize', onResize);
  }, [field]);

  return {
    typing,
    /** Room below, so that the last result can be scrolled up from behind the keyboard. */
    spacer: typing ? Math.round(containerHeight * 0.6) : 0,
    fieldEvents: {
      onFocus: (event: React.FocusEvent) => {
        if (!isTextField(event.target)) return;
        window.clearTimeout(timerRef.current);
        setField(event.target as HTMLElement);
      },
      onBlur: (event: React.FocusEvent) => {
        if (!isTextField(event.target)) return;
        // A tap on a result takes the focus first; the list must not move before the tap lands
        window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => setField(null), 300);
      },
    },
  };
}

export function MapDrawer({
  m,
  layout,
  sheet,
  onSheet,
  hidden,
  title,
  status,
  tabs,
  tab,
  onTab,
  page,
  onPageDone,
  peek,
  children,
  footerRef,
  panelRef,
  containerHeight,
  safeTop,
  safeBottom,
  sideTop,
  onRest,
}: MapDrawerProps) {
  const sheetRef = useRef<HTMLElement | null>(null);
  const peekRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const dragRef = useRef<{ y: number; id: number; from: number; at: number | null } | null>(null);
  const [peekHeight, setPeekHeight] = useState(0);
  const [pageHeight, setPageHeight] = useState(0);
  const [dragFull, setDragFull] = useState<boolean | null>(null);

  const { typing, spacer, fieldEvents } = useTyping(page?.id ?? tab, containerHeight);

  const isSide = layout === 'side';
  const bare = isSide && typing && containerHeight < SHORT_PX;
  const headHeight = bare ? 0 : DRAWER_HEAD_PX;
  const top = bare ? TYPING_TOP_PX : sideTop;
  const bottomPad = isSide ? 0 : safeBottom;
  const fullHeight = Math.max(
    DRAWER_HEAD_PX,
    isSide
      ? containerHeight - top - Math.max(12, safeBottom)
      : containerHeight - safeTop - EXPANDED_TOP_GAP_PX,
  );
  const heights: Record<SheetSnap, number> = {
    fold: DRAWER_HEAD_PX + bottomPad,
    summary: Math.min(fullHeight, DRAWER_HEAD_PX + peekHeight + bottomPad),
    expand: fullHeight,
  };
  const pageVisible = Math.min(
    fullHeight,
    DRAWER_HEAD_PX + pageHeight + bottomPad,
    Math.max(260, containerHeight * (isSide ? 1 : PAGE_MAX_FRACTION)),
  );
  const visible = page ? (typing ? fullHeight : pageVisible) : heights[sheet];
  const showFull = !page && (dragFull ?? sheet === 'expand');
  const showPeek = !page && !showFull && (sheet !== 'fold' || dragFull !== null);

  useLayoutEffect(() => {
    const measure = () => {
      const peekEl = peekRef.current;
      if (peekEl && !peekEl.hidden) {
        // A panel marks where its summary ends; the rest shows once the drawer is open
        const marker = peekEl.querySelector('[data-summary-end]');
        const height = marker
          ? marker.getBoundingClientRect().bottom - peekEl.getBoundingClientRect().top + 14
          : peekEl.scrollHeight;
        if (height > 0) setPeekHeight(Math.ceil(height));
      }
      if (pageRef.current) setPageHeight(pageRef.current.scrollHeight);
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (peekRef.current) observer.observe(peekRef.current);
    if (pageRef.current) observer.observe(pageRef.current);
    return () => observer.disconnect();
  }, [peek, page, showPeek]);

  const resting = Boolean(page) || sheet !== 'expand';
  useEffect(() => {
    if (resting && dragFull === null && !typing) onRest(hidden ? 0 : visible);
  }, [resting, dragFull, hidden, visible, typing, onRest]);

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [tab]);

  // Move focus into the page, and back to the button that opened it
  const pageId = page?.id ?? null;
  const openerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (pageId) {
      if (!openerRef.current && document.activeElement instanceof HTMLElement) {
        openerRef.current = document.activeElement;
      }
      titleRef.current?.focus({ preventScroll: true });
    } else if (openerRef.current) {
      openerRef.current.focus({ preventScroll: true });
      openerRef.current = null;
    }
  }, [pageId]);

  const settle = (height: number, delta: number) => {
    const order: SheetSnap[] = ['fold', 'summary', 'expand'];
    let target = order.reduce((best, snap) =>
      Math.abs(heights[snap] - height) < Math.abs(heights[best] - height) ? snap : best,
    );
    if (target === sheet && Math.abs(delta) > 40) {
      const next = order.indexOf(sheet) + (delta > 0 ? 1 : -1);
      target = order[Math.max(0, Math.min(2, next))];
    }
    const el = sheetRef.current;
    if (el) {
      el.style.transition = '';
      el.style.transform = `translateY(${fullHeight - heights[target]}px)`;
    }
    setDragFull(null);
    onSheet(target);
  };

  const canDrag = !isSide && !page;
  const expanded = Boolean(page) || sheet !== 'fold';
  const helpTopic = (page && (PAGE_HELP[page.id] ?? page.id)) ?? (sheet === 'expand' ? TAB_HELP[tab] : undefined) ?? 'map';

  // Not every resort publishes its snow
  const mapHelp = MAP_HELP.filter((id) => id !== 'snow' || tabs.some((item) => item.id === 'snow'));

  return (
    <section
      ref={(node) => {
        sheetRef.current = node;
        (panelRef as { current: HTMLElement | null }).current = node;
      }}
      aria-label={page ? page.title : title}
      className={cx(
        'md-drawer',
        isSide ? 'is-side' : 'is-bottom',
        showFull && 'is-full',
        bare && 'is-bare',
        typing && containerHeight < SMALL_PX && 'is-lean',
        hidden && 'r3d-hidden',
      )}
      style={
        isSide
          ? { top, height: visible }
          : { height: fullHeight, transform: `translateY(${fullHeight - visible}px)` }
      }
    >
      <div
        className="md-head"
        onPointerDown={(event) => {
          if (!canDrag || (event.target as HTMLElement).closest('button')) return;
          dragRef.current = {
            y: event.clientY,
            id: event.pointerId,
            from: heights[sheet],
            at: null,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          const el = sheetRef.current;
          if (!drag || drag.id !== event.pointerId || !el) return;
          const delta = drag.y - event.clientY;
          if (drag.at === null && Math.abs(delta) < 4) return;
          if (drag.at === null) el.style.transition = 'none';
          drag.at = Math.max(heights.fold, Math.min(heights.expand, drag.from + delta));
          el.style.transform = `translateY(${fullHeight - drag.at}px)`;
          setDragFull(drag.at > heights.summary + 60);
        }}
        onPointerUp={(event) => {
          const drag = dragRef.current;
          dragRef.current = null;
          if (!drag || drag.id !== event.pointerId) return;
          if (drag.at !== null) settle(drag.at, drag.y - event.clientY);
          else if (sheet === 'fold') onSheet('summary');
        }}
        onPointerCancel={() => {
          const drag = dragRef.current;
          dragRef.current = null;
          // Android gives up on a touch when the map keeps the page busy; the drag still counts
          if (drag && drag.at !== null) settle(drag.at, drag.at - drag.from);
        }}
      >
        {canDrag && <span aria-hidden="true" className="md-grabber" />}
        <div className="md-title-row">
          <h2 ref={titleRef} tabIndex={-1} className="md-title">
            {page ? page.title : title}
          </h2>
          <HelpButton topic={helpTopic} more={helpTopic === 'map' ? mapHelp : undefined} />
          {!page && status && <span className="md-status">{status}</span>}
          {page?.onReset && (
            <button type="button" className="md-text-btn" onClick={page.onReset}>
              {m.dock.reset}
            </button>
          )}
          {page ? (
            <button type="button" className="md-text-btn is-strong" onClick={onPageDone}>
              {m.dock.done}
            </button>
          ) : (
            <button
              type="button"
              className="md-chevron"
              aria-label={expanded ? m.dock.collapse : m.dock.open}
              aria-expanded={expanded}
              onClick={() =>
                onSheet(sheet === 'fold' ? 'summary' : sheet === 'summary' ? 'fold' : 'summary')
              }
            >
              {expanded ? <ChevronDown size={24} aria-hidden /> : <ChevronUp size={24} aria-hidden />}
            </button>
          )}
        </div>
      </div>

      {page && (
        <div
          className="md-scroll"
          style={{ height: visible - headHeight }}
          {...fieldEvents}
        >
          <div ref={pageRef} className="md-page" style={{ paddingBottom: 16 }}>
            {page.content}
          </div>
          <div style={{ height: bottomPad + spacer, flexShrink: 0 }} />
        </div>
      )}

      <div ref={peekRef} className="md-peek" hidden={!showPeek}>
        {peek}
      </div>

      <div className="md-full" hidden={!showFull} style={{ height: fullHeight - headHeight }}>
        <div role="tablist" aria-label={m.dock.sections} className="md-tabs" style={{ height: TAB_ROW_PX }}>
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={cx('md-tab', tab === item.id && 'is-active')}
              ref={(el) => {
                if (el && showFull && tab === item.id) {
                  el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
                }
              }}
              onClick={() => onTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div ref={bodyRef} className="md-body" {...fieldEvents}>
          {children}
          {spacer > 0 && <div style={{ height: spacer, flexShrink: 0 }} />}
        </div>
        <div ref={footerRef} className="r3d-panel-footer" />
        <div style={{ height: bottomPad, flexShrink: 0 }} />
      </div>
    </section>
  );
}

export interface DrawerHomeProps {
  m: Resort3dMessages;
  ready: boolean;
  forecast: ResortForecastController;
  lastLift: LastLiftController;
  analysisActive: boolean;
  /** Today's snow in one row, for resorts that publish it. */
  snow?: ReactNode;
  onForecast: () => void;
  onLastLift: () => void;
  onRoute: () => void;
  /** The rider's own routes. */
  ownRoutes?: { label: string; onClick: () => void };
  onSkiPlan?: () => void;
  onAnalysis: () => void;
  onStay?: () => void;
  onMeet?: () => void;
  onDining?: () => void;
  onAr?: () => void;
}

/** Whole degrees and whole centimetres: these are read at a glance, with gloves on. */
function tileTemp(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(Math.round(value)) : '—';
}

function tileSnow(value: number | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return value > 0 && value < 1 ? '<1' : String(Math.round(value));
}

export function DrawerHome({
  m,
  ready,
  forecast,
  lastLift,
  analysisActive,
  snow,
  onForecast,
  onLastLift,
  onRoute,
  ownRoutes,
  onSkiPlan,
  onAnalysis,
  onStay,
  onMeet,
  onDining,
  onAr,
}: DrawerHomeProps) {
  const format = useFormat();
  const data = forecast.forecast;
  const elevationM = forecast.geo?.elevations[forecast.elevation];
  const hasLift = lastLift.bases.length > 0;
  const minutes = lastLift.status.remainingMinutes;
  const left =
    minutes <= 0
      ? m.lastLift.closedNow
      : format(m.dock.left, {
          time:
            minutes >= 60
              ? `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')}`
              : `${minutes}m`,
        });

  const tools = [
    { id: 'route', label: m.dock.route, Icon: Route, onClick: onRoute, needsMap: true },
    ownRoutes && {
      id: 'day',
      label: ownRoutes.label,
      Icon: ListOrdered,
      onClick: ownRoutes.onClick,
      needsMap: true,
    },
    onMeet && { id: 'meet', label: m.meet.tool, Icon: Flag, onClick: onMeet, needsMap: true },
    onSkiPlan && { id: 'plan', label: m.dock.skiPlan, Icon: CalendarDays, onClick: onSkiPlan },
    {
      id: 'analysis',
      label: m.dock.analysis,
      Icon: Mountain,
      onClick: onAnalysis,
      active: analysisActive,
      needsMap: true,
    },
    onStay && { id: 'stay', label: m.stay.tool, Icon: BedDouble, onClick: onStay, needsMap: true },
    onDining && { id: 'dining', label: m.dining.title, Icon: Utensils, onClick: onDining, needsMap: true },
    onAr && { id: 'ar', label: m.dock.ar, Icon: Binoculars, onClick: onAr },
  ].filter(Boolean) as Array<{
    id: string;
    label: string;
    Icon: typeof Route;
    onClick: () => void;
    active?: boolean;
    needsMap?: boolean;
  }>;

  return (
    <div className="md-home">
      <div className="md-tiles">
        <button type="button" className="md-tile" onClick={onForecast}>
          <b className="md-tile-value">
            {tileTemp(data?.current?.tempC)}
            <small>°C</small>
          </b>
          <span className="md-tile-label">
            {typeof elevationM === 'number' ? `${elevationM} m` : m.dock.temperature}
          </span>
        </button>
        <button type="button" className="md-tile" onClick={onForecast}>
          <b className="md-tile-value">
            {tileSnow(data?.next24hSnowCm)}
            <small>cm</small>
          </b>
          <span className="md-tile-label">{m.dock.newSnow}</span>
        </button>
        <button type="button" className="md-tile" disabled={!hasLift} onClick={onLastLift}>
          <b className="md-tile-value is-warn">
            {hasLift ? formatMinutesHHmm(lastLift.config.closingMinutes) : '—'}
          </b>
          <span className={cx('md-tile-label', hasLift && 'is-warn')}>
            {hasLift ? left : m.dock.lastLift}
          </span>
          <span className="sr-only">{m.dock.lastLift}</span>
        </button>
      </div>
      {snow}
      <div className={cx('md-tools', tools.length > 5 && 'is-many')} role="group" aria-label={m.dock.tools}>
        {tools.map((tool) => (
          <button
            key={tool.id}
            type="button"
            disabled={tool.needsMap && !ready}
            aria-pressed={tool.active}
            className={cx('md-tool', tool.active && 'is-active')}
            onClick={tool.onClick}
          >
            <tool.Icon size={22} strokeWidth={1.9} aria-hidden />
            <span>{tool.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export interface LayersPageProps {
  m: Resort3dMessages;
  groups: Array<{
    title: string;
    rows: Array<
      | { kind: 'switch'; id: string; label: string; on: boolean; onChange: (on: boolean) => void }
      | { kind: 'link'; id: string; label: string; detail?: string; onClick: () => void }
    >;
  }>;
}

export function LayersPage({ groups }: LayersPageProps) {
  return (
    <div className="md-groups">
      {groups
        .filter((group) => group.rows.length > 0)
        .map((group) => (
          <section key={group.title}>
            <h3 className="md-group-title">{group.title}</h3>
            <div className="md-group">
              {group.rows.map((row) =>
                row.kind === 'switch' ? (
                  <button
                    key={row.id}
                    type="button"
                    role="switch"
                    aria-checked={row.on}
                    className="md-row"
                    onClick={() => row.onChange(!row.on)}
                  >
                    <span>{row.label}</span>
                    <span aria-hidden="true" className={cx('md-switch', row.on && 'is-on')} />
                  </button>
                ) : (
                  <button key={row.id} type="button" className="md-row" onClick={row.onClick}>
                    {row.id === 'heatmap' && <Flame size={20} aria-hidden />}
                    <span>{row.label}</span>
                    {row.detail && <span className="md-row-detail">{row.detail}</span>}
                    <ChevronDown size={20} aria-hidden className="md-row-go" />
                  </button>
                ),
              )}
            </div>
          </section>
        ))}
    </div>
  );
}

export function forecastCacheLabel(
  m: Resort3dMessages,
  format: (template: string, values: Record<string, string | number>) => string,
  forecast: ResortForecastController,
): string | null {
  const data = forecast.forecast;
  // The app also reuses a recent forecast while online; only an old one is worth a warning
  if (!data?.fromCache || Date.now() - data.fetchedAt < 3 * 3600_000) return null;
  return format(m.dock.forecastCached, { time: formatUpdatedTime(data.fetchedAt) });
}
