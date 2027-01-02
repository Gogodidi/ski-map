import {
  createContext,
  useContext,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Bed, ExternalLink, Utensils } from 'lucide-react';
import { getActiveTimeZone } from '../../../core/timeZone.ts';
import type { OfficialStatusPage } from '../../../data/officialStatus.ts';
import type { RunCondition, RunStatus } from '../../../data/resortConditions.ts';
import type { ResortConditions } from './useResortConditions.ts';
import { Icon } from '../../icons.tsx';
import { cx } from '../../cx.ts';
import { useFormat } from '../../i18n.tsx';
import type { Resort3dMessages, SupportedLocale } from '../../locales.ts';
import {
  BLUE_LEVEL,
  LEVEL_COLORS,
  LIFT_GROUPS,
  classifyLiftGroup,
  filterCatalogEntries,
  formatLength,
  getLevelKey,
  useEntryFormatter,
  type CameraTargetMode,
  type CatalogEntry,
  type EndpointSide,
  type LiftGroup,
  type MergedRouteStep,
  type PlannedRoute,
  type ResortPoi,
  type ResortSpot,
  type RouteFilter,
  type RouteMissingReason,
  type RouteSuggestion,
  type SelectedEndpoint,
} from './resortViewTypes.ts';

const SELECT_CHEVRON_BG =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1.5 1.5L6 6l4.5-4.5' stroke='%231d5c99' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round' fill='none'/%3E%3C/svg%3E\")";

const NO_CONDITIONS: ResortConditions = { available: false, byId: {} };

const KANA_PATTERN = /[\u3040-\u30ff]/;
const ROUTE_FILTER_OPTIONS: RouteFilter[] = ['any', 'avoidAdvanced', 'beginner'];

/** Where blue runs exist, "beginner" means green and blue, and the middle option drops only black. */
export function routeFilterLabel(m: Resort3dMessages, opt: RouteFilter, hasBlueRuns: boolean): string {
  return hasBlueRuns && opt !== 'any' ? m.route[`${opt}Europe`] : m.route[opt];
}

export const FooterPortalContext = createContext<HTMLDivElement | null>(null);

export function PanelFooterPortal({ children }: { children: ReactNode }) {
  const target = useContext(FooterPortalContext);
  return target ? createPortal(children, target) : <>{children}</>;
}

export function EntryMark({ entry }: { entry: { kind: CatalogEntry['kind'] | 'place'; level: number } }) {
  if (entry.kind === 'place') {
    return <Utensils size={18} aria-hidden="true" style={{ color: 'var(--r3d-dining)', flexShrink: 0 }} />;
  }
  if (entry.kind === 'lift') {
    return (
      <Icon
        name="lift"
        width={20}
        height={20}
        style={{ color: 'var(--gs-color-text)', flexShrink: 0 }}
      />
    );
  }
  const color = LEVEL_COLORS[getLevelKey(entry.level)] ?? LEVEL_COLORS.unknown;
  return (
    <span
      aria-hidden="true"
      className="r3d-piste-dot"
      style={{ background: color }}
    />
  );
}

function SectionHeading({
  children,
  quiet = false,
}: {
  children: ReactNode;
  quiet?: boolean;
}) {
  return <h3 className={cx('r3d-section-title', quiet && 'is-quiet')}>{children}</h3>;
}

function TextLinkButton({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" onClick={onClick} className="r3d-text-link-btn">
      {children}
    </button>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  autoFocus,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoFocus?: boolean;
}) {
  return (
    <input
      type="search"
      value={value}
      autoFocus={autoFocus}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
      className="r3d-search-input"
    />
  );
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      style={{ backgroundImage: SELECT_CHEVRON_BG }}
      className="r3d-select"
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}

function buildRegionOptions(m: Resort3dMessages, regions: string[]) {
  return [
    { value: '', label: m.list.allRegions },
    ...regions.map((label, idx) => ({ value: String(idx), label })),
  ];
}

function EntryListRow({
  mark,
  title,
  detail,
  selected,
  trailing,
  onClick,
}: {
  mark: ReactNode;
  title: string;
  detail: string;
  selected?: boolean;
  trailing?: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={selected || undefined}
      className={cx('r3d-entry-row', selected && 'is-selected')}
    >
      {mark}
      <span className="r3d-entry-text">
        <span className="r3d-entry-title">{title}</span>
        <span className="r3d-entry-detail">{detail}</span>
      </span>
      {trailing}
    </button>
  );
}

const clockAt = (ms: number) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: getActiveTimeZone(),
    hour: '2-digit',
    minute: '2-digit',
  }).format(ms);

function StatusBadge({ m, condition }: { m: Resort3dMessages; condition: RunCondition | undefined }) {
  const status: RunStatus = condition?.status ?? 'unknown';
  return <span className={cx('r3d-status', `is-${status}`)}>{condition?.over ? m.conditions.over : m.conditions[status]}</span>;
}

/** How many are open, and when each resort's website said so. */
function ConditionsSummary({
  m,
  kind,
  entries,
  conditions,
  pages,
}: {
  m: Resort3dMessages;
  kind: 'piste' | 'lift';
  entries: CatalogEntry[];
  conditions: ResortConditions;
  pages: OfficialStatusPage[];
}) {
  const format = useFormat();
  // Where we can't read the website, the link is still the way to find out
  if (pages.length === 0) return null;
  return (
    <div className="r3d-status-links">
      {pages.map((page) => {
        // The pieces of one run share one condition, so each run counts once
        const here = new Set<RunCondition>();
        for (const entry of entries) {
          const condition = entry.kind === kind ? conditions.byId[entry.id] : undefined;
          if (condition?.source.id === page.id) here.add(condition);
        }
        const known = [...here].filter((c) => c.status !== 'unknown');
        const open = known.filter((c) => c.status === 'open' || c.status === 'part').length;
        const at = [...here][0]?.source.at;
        return (
          <a key={page.id} href={page.url} target="_blank" rel="noreferrer">
            <b>{page.name}</b>
            <span>
              {known.length > 0
                ? format(m.conditions.count, { open, all: known.length })
                : m.conditions.unknown}
              {at ? ` · ${format(m.conditions.readAt, { time: clockAt(at) })}` : ''}
            </span>
            <ExternalLink size={14} aria-hidden />
          </a>
        );
      })}
    </div>
  );
}

function ConditionLine({
  m,
  condition,
  page,
}: {
  m: Resort3dMessages;
  condition: RunCondition | undefined;
  page: OfficialStatusPage;
}) {
  const format = useFormat();
  const at = condition?.source.at;
  // The website that answered for this lift: on some maps it is the resort next door
  const { name, url } = condition?.source ?? page;
  return (
    <div className="r3d-status-line">
      <StatusBadge m={m} condition={condition} />
      {condition?.from && condition.to && (
        <span>{format(m.conditions.hours, { from: condition.from, to: condition.to })}</span>
      )}
      <a href={url} target="_blank" rel="noreferrer">
        {format(m.conditions.source, { resort: name })}
        {at ? ` ${clockAt(at)}` : ''}
        <ExternalLink size={13} aria-hidden />
      </a>
    </div>
  );
}

export function PisteLiftListTab({
  m,
  kind,
  entries,
  regions,
  selected,
  conditions = NO_CONDITIONS,
  statusPages = [],
  onSelect,
}: {
  m: Resort3dMessages;
  kind: 'piste' | 'lift';
  entries: CatalogEntry[];
  regions: string[];
  selected: CatalogEntry | null;
  conditions?: ResortConditions;
  statusPages?: OfficialStatusPage[];
  onSelect: (entry: CatalogEntry) => void;
}) {
  const { name, describe } = useEntryFormatter(m, regions);
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState('');
  const [level, setLevel] = useState('');
  const [liftGroup, setLiftGroup] = useState('');

  const filtered = filterCatalogEntries(entries, kind, {
    query,
    region: region === '' ? null : Number(region),
    level: level === '' ? null : Number(level),
    lift: liftGroup === '' ? null : (liftGroup as LiftGroup),
  });

  const availableLiftGroups = new Set(
    entries.filter((entry) => entry.kind === 'lift').map((entry) => classifyLiftGroup(entry.liftType)),
  );

  return (
    <div className="r3d-section" style={{ gap: 12 }}>
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder={kind === 'piste' ? m.list.searchPistes : m.list.searchLifts}
      />
      <div data-summary-end="" className="r3d-filter-row">
        {regions.length > 1 && (
          <FilterSelect
            label={m.list.allRegions}
            value={region}
            onChange={setRegion}
            options={buildRegionOptions(m, regions)}
          />
        )}
        {kind === 'piste' ? (
          <FilterSelect
            label={m.list.allLevels}
            value={level}
            onChange={setLevel}
            options={[
              { value: '', label: m.list.allLevels },
              { value: '1', label: m.level.beginner },
              ...(entries.some((entry) => entry.kind === 'piste' && entry.level === BLUE_LEVEL)
                ? [{ value: String(BLUE_LEVEL), label: m.level.blue }]
                : []),
              { value: '2', label: m.level.intermediate },
              { value: '3', label: m.level.advanced },
            ]}
          />
        ) : (
          <FilterSelect
            label={m.list.allTypes}
            value={liftGroup}
            onChange={setLiftGroup}
            options={[
              { value: '', label: m.list.allTypes },
              ...LIFT_GROUPS.filter((group) => availableLiftGroups.has(group)).map((group) => ({
                value: group,
                label: m.list.liftGroup[group],
              })),
            ]}
          />
        )}
      </div>

      <ConditionsSummary m={m} kind={kind} entries={entries} conditions={conditions} pages={statusPages} />

      {filtered.length > 0 ? (
        <ul className="r3d-entry-list">
          {filtered.map((entry) => (
            <li key={entry.id}>
              <EntryListRow
                mark={<EntryMark entry={entry} />}
                title={name(entry)}
                detail={describe(entry)}
                selected={selected?.id === entry.id}
                trailing={
                  conditions.available ? (
                    <StatusBadge m={m} condition={conditions.byId[entry.id]} />
                  ) : undefined
                }
                onClick={() => onSelect(entry)}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="r3d-empty-msg">{m.list.empty}</p>
      )}
    </div>
  );
}

export function EndpointPicker({
  m,
  end,
  entries,
  regions,
  other,
  onPick,
  onCancel,
  onMap,
  autoFocus,
}: {
  m: Resort3dMessages;
  end: EndpointSide;
  entries: CatalogEntry[];
  regions: string[];
  other: SelectedEndpoint | null;
  onPick: (endpoint: SelectedEndpoint) => void;
  onCancel: () => void;
  onMap: () => void;
  autoFocus?: boolean;
}) {
  const { format, kindText, pointName, pointPlace } = useEntryFormatter(m, regions);
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState('');

  const matches = filterCatalogEntries(entries, 'both', {
    query,
    region: region === '' ? null : Number(region),
    level: null,
    lift: null,
  }).filter((entry) => Boolean(entry.name));

  const primaryAt = end === 'from' ? 'start' : 'end';
  const secondaryAt = primaryAt === 'start' ? 'end' : 'start';
  const options: SelectedEndpoint[] = matches.flatMap((entry) => [
    { entry, at: primaryAt },
    { entry, at: secondaryAt },
  ]);
  const otherLabel = m.mark[end === 'from' ? 'end' : 'start'];

  return (
    <div className="r3d-section" style={{ gap: 12 }}>
      <div className="r3d-section-row">
        <h2 style={{ margin: 0, fontSize: 18, lineHeight: '28px', fontWeight: 700 }}>
          {end === 'from' ? m.pick.from : m.pick.to}
        </h2>
        <TextLinkButton onClick={onCancel}>{m.pick.cancel}</TextLinkButton>
      </div>

      <div className="r3d-picker-banner">
        <span className="r3d-picker-banner-text">
          {other
            ? format(m.pick.other, { end: otherLabel, name: pointName(other) })
            : m.pick.nextTo}
        </span>
        <button type="button" onClick={onMap} className="r3d-onmap-btn">
          <Icon name="pin" width={16} height={16} />
          {m.pick.onMap}
        </button>
      </div>

      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder={m.pick.search}
        autoFocus={autoFocus}
      />

      {regions.length > 1 && (
        <div className="r3d-filter-row">
          <FilterSelect
            label={m.list.allRegions}
            value={region}
            onChange={setRegion}
            options={buildRegionOptions(m, regions)}
          />
        </div>
      )}

      {options.length > 0 ? (
        <ul className="r3d-entry-list">
          {options.map((opt) => (
            <li key={`${opt.entry.id}-${opt.at}`}>
              <EntryListRow
                mark={<EntryMark entry={opt.entry} />}
                title={pointName(opt)}
                detail={`${pointPlace(opt)}${m.join}${kindText(opt.entry)}`}
                trailing={
                  other && other.entry.id === opt.entry.id && other.at === opt.at ? (
                    <em
                      style={{
                        marginLeft: 'auto',
                        flexShrink: 0,
                        fontSize: 12,
                        fontStyle: 'normal',
                        color: 'var(--r3d-muted)',
                      }}
                    >
                      {format(m.pick.samePlace, { end: otherLabel })}
                    </em>
                  ) : undefined
                }
                onClick={() => onPick(opt)}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="r3d-empty-msg">{m.list.empty}</p>
      )}
    </div>
  );
}

export function EntryDetailPanel({
  m,
  entry,
  conditions = NO_CONDITIONS,
  statusPages = [],
  regions,
  camera,
  onCamera,
  onFly,
  onUse,
  onClose,
}: {
  m: Resort3dMessages;
  entry: CatalogEntry;
  conditions?: ResortConditions;
  statusPages?: OfficialStatusPage[];
  regions: string[];
  camera: CameraTargetMode;
  onCamera: (mode: CameraTargetMode) => void;
  onFly: () => void;
  onUse: (side: EndpointSide) => void;
  onClose: () => void;
}) {
  const { name, describe } = useEntryFormatter(m, regions);
  const isLift = entry.kind === 'lift';
  const vehicleLabel =
    entry.liftType === 'chair_lift'
      ? m.detail.chair
      : ['gondola', 'cable_car', 'mixed_lift'].includes(entry.liftType)
        ? m.detail.cabin
        : null;

  const cameraModes: Array<{ key: CameraTargetMode; label: string }> = isLift
    ? [
        ...(vehicleLabel ? [{ key: 'vehicle' as const, label: vehicleLabel }] : []),
        { key: 'whole', label: m.detail.whole },
        { key: 'start', label: m.detail.bottom },
        { key: 'end', label: m.detail.top },
      ]
    : [];

  return (
    <section className="r3d-section" style={{ gap: 12 }} aria-label={name(entry)}>
      <h2 className="r3d-detail-heading">
        <EntryMark entry={entry} />
        <span style={{ minWidth: 0 }}>{name(entry)}</span>
      </h2>
      <p className="r3d-hint-text" style={{ margin: '-4px 0 0', fontSize: 13 }}>
        {describe(entry, true)}
      </p>
      {statusPages[0] && (
        <ConditionLine m={m} condition={conditions.byId[entry.id]} page={statusPages[0]} />
      )}

      <PanelFooterPortal>
        <div className="r3d-action-row">
          <button type="button" onClick={onClose} className="r3d-btn-secondary">
            {m.detail.clear}
          </button>
          <button
            type="button"
            onClick={onFly}
            className="r3d-btn-primary"
          >
            {isLift ? m.detail.flyLift : m.detail.flyPiste}
          </button>
        </div>
      </PanelFooterPortal>

      <div
        data-summary-end={isLift ? undefined : ''}
        className="r3d-action-row"
      >
        <button type="button" onClick={() => onUse('from')} className="r3d-btn-chip">
          <span className="r3d-truncate">
            {isLift ? m.detail.liftFrom : m.detail.setFrom}
          </span>
        </button>
        <button type="button" onClick={() => onUse('to')} className="r3d-btn-chip">
          <span className="r3d-truncate">
            {isLift ? m.detail.liftTo : m.detail.setTo}
          </span>
        </button>
      </div>

      {cameraModes.length > 0 && (
        <div
          data-summary-end=""
          role="radiogroup"
          aria-label={m.detail.cameras}
          className="r3d-camera-group"
        >
          {cameraModes.map((mode) => (
            <button
              key={mode.key}
              type="button"
              role="radio"
              aria-checked={camera === mode.key}
              onClick={() => onCamera(mode.key)}
              className={cx('r3d-camera-btn', camera === mode.key && 'is-active')}
            >
              {mode.label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

export function RouteTab({
  m,
  mobile,
  regions,
  from,
  to,
  filter,
  route,
  missing,
  steps,
  activeStep,
  suggestions,
  browse,
  onPick,
  onSwap,
  onClear,
  onFilter,
  hasBlueRuns = false,
  onSuggestion,
  onBrowse,
  onStep,
  onFit,
  onFly,
  onReverse,
  onConvertToPlan,
  compact = false,
}: {
  m: Resort3dMessages;
  mobile: boolean;
  regions: string[];
  from: SelectedEndpoint | null;
  to: SelectedEndpoint | null;
  filter: RouteFilter;
  route: PlannedRoute | null;
  missing: RouteMissingReason | null;
  steps: MergedRouteStep[];
  activeStep: number | null;
  suggestions: RouteSuggestion[];
  browse: boolean;
  onPick: (side: EndpointSide) => void;
  onSwap: () => void;
  onClear: () => void;
  onFilter: (filter: RouteFilter) => void;
  hasBlueRuns?: boolean;
  onSuggestion: (suggestion: RouteSuggestion) => void;
  onBrowse: (browse: boolean) => void;
  onStep: (index: number) => void;
  onFit: () => void;
  onFly: () => void;
  onReverse: () => void;
  onConvertToPlan?: () => void;
  compact?: boolean;
}) {
  const { format, name, kindText, pointName, pointPlace } = useEntryFormatter(m, regions);

  const renderEndpointButton = (side: EndpointSide, point: SelectedEndpoint | null) => (
    <button
      type="button"
      onClick={() => onPick(side)}
      aria-label={`${side === 'from' ? m.route.from : m.route.to}${point ? ` ${pointName(point)}` : ''}`}
      className={cx('r3d-endpoint-btn', side === 'to' && 'is-to')}
    >
      <span
        aria-hidden="true"
        className={cx('r3d-marker-dot', side === 'from' ? 'is-from' : 'is-to')}
      />
      <span className="r3d-endpoint-text">
        <span className={cx('r3d-endpoint-name', Boolean(point) && 'has-value')}>
          {point ? pointName(point) : side === 'from' ? m.route.from : m.route.to}
        </span>
        {point && !compact && (
          <span className="r3d-endpoint-place">{pointPlace(point)}</span>
        )}
      </span>
    </button>
  );

  const hasBothEndpoints = Boolean(from && to);
  const showSuggestions = (!route || browse) && suggestions.length > 0;

  const routeActions = (
    <div
      data-summary-end={compact ? '' : undefined}
      style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
    >
      <div className="r3d-action-row">
        <button type="button" onClick={onClear} className="r3d-btn-secondary">
          {m.route.clear}
        </button>
        <button
          type="button"
          onClick={onFly}
          className="r3d-btn-primary"
        >
          {m.route.fly}
        </button>
      </div>
      {onConvertToPlan && (
        <button type="button" onClick={onConvertToPlan} className="srp-convert-btn">
          {m.skiPlanner?.convertFromRoute || '轉為導航路線'}
        </button>
      )}
      {!compact && steps.some((step) => !step.entry) && (
        <p className="r3d-hint-text" style={{ margin: 0, textAlign: 'center' }}>
          {m.route.walkNote}
        </p>
      )}
    </div>
  );

  const filterLabel = (opt: RouteFilter) => routeFilterLabel(m, opt, hasBlueRuns);

  return (
    <div className="r3d-route-root">
      <section className="r3d-section">
        <div className="r3d-section-row" hidden={compact && Boolean(route)}>
          {!compact && <SectionHeading>{m.route.title}</SectionHeading>}
          {route && !browse ? (
            <TextLinkButton onClick={() => onBrowse(true)}>
              {m.route.recommended}
            </TextLinkButton>
          ) : from || to ? (
            <TextLinkButton onClick={onClear}>{m.route.clear}</TextLinkButton>
          ) : (
            <span className="r3d-hint-text">{m.route.hint}</span>
          )}
        </div>

        <div className={cx('r3d-endpoint-box', compact && 'is-compact')}>
          {!compact && <span aria-hidden="true" className="r3d-endpoint-line" />}
          {renderEndpointButton('from', from)}
          {renderEndpointButton('to', to)}
          <button
            type="button"
            aria-label={m.route.swap}
            disabled={!from && !to}
            onClick={onSwap}
            className="r3d-swap-btn"
          >
            <Icon name="swap" width={17} height={17} />
          </button>
        </div>
      </section>

      <section className="r3d-section">
        {!(mobile && route) && !compact && (
          <SectionHeading>{m.route.filter}</SectionHeading>
        )}
        <div
          role="radiogroup"
          aria-label={m.route.filter}
          className="r3d-filter-pills"
        >
          {ROUTE_FILTER_OPTIONS.map((opt) => (
            <button
              key={opt}
              type="button"
              role="radio"
              aria-checked={filter === opt}
              onClick={() => onFilter(opt)}
              className={cx('r3d-filter-pill', filter === opt && 'is-active')}
            >
              {filterLabel(opt)}
            </button>
          ))}
        </div>
      </section>

      {hasBothEndpoints && missing && (
        <div role="alert" className="r3d-alert-box">
          <strong style={{ fontSize: 14 }}>
            {missing.kind === 'same'
              ? m.route.same
              : missing.kind === 'blocked'
                ? format(m.route.blocked, { filter: filterLabel(filter) })
                : m.route.none}
          </strong>
          <span style={{ color: 'var(--r3d-muted)' }}>
            {missing.kind === 'same'
              ? m.route.sameBody
              : missing.kind === 'blocked'
                ? format(m.route.blockedBody, { other: filterLabel(missing.other) })
                : m.route.noneBody}
          </span>
          <div className="r3d-alert-actions">
            <button
              type="button"
              onClick={() => onPick('to')}
              className="r3d-alert-btn"
            >
              {m.route.changeTo}
            </button>
            {missing.kind === 'blocked' ? (
              <button
                type="button"
                onClick={() => onFilter(missing.other)}
                className="r3d-alert-btn is-primary"
              >
                {format(m.route.useFilter, { filter: filterLabel(missing.other) })}
              </button>
            ) : (
              missing.kind === 'none' &&
              missing.reverse && (
                <button
                  type="button"
                  onClick={onReverse}
                  className="r3d-alert-btn is-primary"
                >
                  {m.route.reverse}
                </button>
              )
            )}
          </div>
        </div>
      )}

      {showSuggestions && (
        <section className="r3d-section">
          <div className="r3d-section-row">
            <SectionHeading>{m.route.recommended}</SectionHeading>
            {browse && (
              <TextLinkButton onClick={() => onBrowse(false)}>
                {m.route.back}
              </TextLinkButton>
            )}
          </div>
          <ul
            data-summary-end=""
            className={cx('r3d-suggestions', compact && 'is-compact')}
          >
            {suggestions.map((suggestion) => {
              const isSelected =
                from?.entry.id === suggestion.from.entry.id &&
                from.at === suggestion.from.at &&
                to?.entry.id === suggestion.to.entry.id &&
                to.at === suggestion.to.at;
              return (
                <li key={suggestion.id}>
                  <button
                    type="button"
                    onClick={() => onSuggestion(suggestion)}
                    aria-current={isSelected || undefined}
                    className={cx('r3d-suggestion-card', isSelected && 'is-selected')}
                  >
                    {suggestion.image ? (
                      <img
                        src={suggestion.image}
                        alt=""
                        width={72}
                        height={52}
                        loading="lazy"
                        className="r3d-suggestion-thumb"
                      />
                    ) : (
                      <span className="r3d-suggestion-thumb-fallback">
                        <Icon name="route" />
                      </span>
                    )}
                    <span className="r3d-suggestion-body">
                      <b className="r3d-suggestion-name">{suggestion.name}</b>
                      <span className="r3d-suggestion-meta">
                        {suggestion.route ? (
                          <>
                            <Icon name="clock" width={14} height={14} />
                            {format(m.route.card, {
                              minutes: Math.max(1, Math.round(suggestion.route.durationS / 60)),
                              distance: formatLength(suggestion.route.distanceM),
                            })}
                          </>
                        ) : (
                          m.route.cardNone
                        )}
                      </span>
                    </span>
                    <Icon
                      name="chevron"
                      width={16}
                      height={16}
                      style={{ marginLeft: 'auto', flexShrink: 0, color: 'var(--r3d-link)' }}
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {route && !browse && (
        <>
          <dl className="r3d-route-stats">
            {[
              {
                label: m.route.distance,
                value:
                  route.distanceM >= 1000
                    ? (route.distanceM / 1000).toFixed(2)
                    : String(Math.round(route.distanceM)),
                unit: route.distanceM >= 1000 ? 'km' : 'm',
              },
              {
                label: m.route.drop,
                value: String(Math.round(route.dropM)),
                unit: 'm',
              },
              {
                label: m.route.lifts,
                value: String(route.liftCount),
                unit: m.route.liftsUnit,
              },
              {
                label: m.route.time,
                value: String(Math.max(1, Math.round(route.durationS / 60))),
                unit: m.route.minutesUnit,
              },
            ].map((stat) => (
              <div key={stat.label} className="r3d-stat-cell">
                <dt>{stat.label}</dt>
                <dd>
                  {stat.value}
                  <span className="r3d-stat-unit">{stat.unit}</span>
                </dd>
              </div>
            ))}
          </dl>

          <p className="r3d-hint-text" style={{ margin: '-4px 0 0' }}>
            {m.route.timeNote}
          </p>

          {compact && routeActions}

          <section className="r3d-section" style={{ gap: 4 }}>
            <div className="r3d-section-row">
              <SectionHeading quiet>{m.route.steps}</SectionHeading>
              <TextLinkButton onClick={onFit}>{m.route.fit}</TextLinkButton>
            </div>
            <ol className="r3d-step-list">
              {steps.map((step, index) => (
                <li key={index}>
                  <button
                    type="button"
                    onClick={() => onStep(index)}
                    aria-current={activeStep === index || undefined}
                    className={cx('r3d-step-btn', activeStep === index && 'is-active')}
                  >
                    {step.entry ? (
                      <EntryMark entry={step.entry} />
                    ) : (
                      <Icon
                        name="route"
                        width={20}
                        height={20}
                        style={{ color: '#f19a24', flexShrink: 0 }}
                      />
                    )}
                    <span className="r3d-truncate" style={{ minWidth: 0 }}>
                      {step.entry ? name(step.entry) : m.route.walk}
                    </span>
                    <small className="r3d-step-meta">
                      {step.entry
                        ? `${kindText(step.entry)}${m.join}${formatLength(step.metres)}`
                        : formatLength(step.metres)}
                    </small>
                  </button>
                </li>
              ))}
            </ol>
          </section>

          {!compact && <PanelFooterPortal>{routeActions}</PanelFooterPortal>}
        </>
      )}
    </div>
  );
}

export function poiNames(poi: ResortPoi, locale: string) {
  const names = poi.name;
  if (!names) return { title: null, other: null, otherLang: 'en' as const };

  let primary: string | undefined;
  if (locale === 'ja') {
    primary = names.ja || names.en || names.zh;
  } else if (locale === 'en') {
    primary = names.en || names.ja;
  } else if (locale === 'ko') {
    primary = names.ko || names.en || names.ja;
  } else {
    primary =
      names.zh || (KANA_PATTERN.test(names.ja ?? '') && names.en ? names.en : names.ja || names.en);
  }

  const secondary = [names.ja, names.en].find((val) => val && val !== primary) ?? null;
  return {
    title: primary ?? null,
    other: secondary,
    otherLang: secondary === names.ja ? ('ja' as const) : ('en' as const),
  };
}

/** A Latin lift name inside a Chinese or Japanese sentence gets a space on both sides. */
export function spacedLiftName(name: string, locale: SupportedLocale): string {
  if (locale === 'en' || (locale as string) === 'ko') return name;
  return name.replace(/^(?=[A-Za-z0-9])/, ' ').replace(/(?<=[A-Za-z0-9#.])$/, ' ');
}

/** The name to show for a place, in the reader's language when it has one. */
export function poiTitle(poi: ResortPoi, locale: SupportedLocale): string | null {
  return poiNames(poi, locale).title;
}

export function PoiCard({
  m,
  locale,
  poi,
  nearestLift,
  stay,
  onClose,
}: {
  m: Resort3dMessages;
  locale: SupportedLocale;
  poi: ResortPoi;
  /** Without an action, `label` tells that this already is the stay. */
  stay?: { label: string; onChoose?: () => void } | null;
  nearestLift: { name: string; metres: number } | null;
  onClose: () => void;
}) {
  const format = useFormat();
  const poiMsg = m.poi;
  const isParking = poi.kind === 'parking';
  const { title, other, otherLang } = poiNames(poi, locale);
  const heading = title ?? (isParking ? poiMsg.parking : poiMsg.lodging);
  const typeMap = poiMsg.type as Record<string, string>;
  const lodgingType = isParking ? null : (typeMap[poi.type] ?? null);
  const coords = `${poi.lat},${poi.lon}`;

  const liftDisplay = nearestLift && spacedLiftName(nearestLift.name, locale);

  const facts = [
    nearestLift &&
      format(poiMsg.nearLift, {
        lift: liftDisplay ?? '',
        metres: (
          nearestLift.metres < 1000
            ? Math.max(50, Math.round(nearestLift.metres / 50) * 50)
            : Math.round(nearestLift.metres / 100) * 100
        ).toLocaleString(locale),
      }),
    isParking && poi.fee === 'no' && poiMsg.free,
    isParking && poi.fee === 'yes' && poiMsg.paid,
    isParking && poi.capacity && format(poiMsg.spaces, { count: poi.capacity.toLocaleString(locale) }),
    !isParking && poi.stars && format(poiMsg.stars, { count: String(poi.stars) }),
    !isParking && poi.rooms && format(poiMsg.rooms, { count: String(poi.rooms) }),
  ].filter((item): item is string => Boolean(item));

  const links = isParking
    ? [
        {
          href: `https://www.google.com/maps/dir/?api=1&destination=${coords}&travelmode=driving`,
          text: poiMsg.drive,
        },
      ]
    : [
        ...(poi.website && /^https?:\/\//i.test(poi.website)
          ? [{ href: poi.website, text: poiMsg.website }]
          : []),
        {
          href: `https://www.google.com/maps/search/?api=1&query=${coords}`,
          text: poiMsg.googleMaps,
        },
      ];

  return (
    <section aria-label={heading} className="r3d-floating-card">
      <div className="r3d-card-head">
        <p className="r3d-card-kicker">
          <span
            aria-hidden="true"
            className={cx('r3d-poi-badge', !isParking && 'is-lodging')}
          >
            {isParking ? 'P' : <Bed size={11} strokeWidth={2.4} />}
          </span>
          {isParking
            ? poiMsg.parking
            : lodgingType
              ? `${poiMsg.lodging}${m.join}${lodgingType}`
              : poiMsg.lodging}
        </p>
        <button
          type="button"
          aria-label={format(m.spot.closeA11y, { title: heading })}
          onClick={onClose}
          className="r3d-card-close"
        >
          <Icon name="close" width={18} height={18} />
        </button>
      </div>

      <div style={{ marginTop: -4, display: 'flex', flexDirection: 'column' }}>
        <h2 className="r3d-card-title">{heading}</h2>
        {other && (
          <p lang={otherLang} className="r3d-card-sub">
            {other}
          </p>
        )}
      </div>

      {facts.length > 0 && (
        <ul className="r3d-card-facts">
          {facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      )}

      {stay &&
        (stay.onChoose ? (
          <button type="button" className="ll-btn is-primary st-choose" onClick={stay.onChoose}>
            {stay.label}
          </button>
        ) : (
          <p className="st-chosen">{stay.label}</p>
        ))}

      <div className="r3d-card-links">
        {links.map((link) => (
          <a
            key={link.href}
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            className="r3d-card-link"
          >
            {link.text}
            <Icon name="arrow" width={16} height={16} />
          </a>
        ))}
      </div>

      <p className="r3d-card-note">
        {isParking ? poiMsg.parkingNote : poi.id.startsWith('ov/') ? poiMsg.lodgingNoteOverture : poiMsg.lodgingNote}
      </p>
    </section>
  );
}

export function SpotCard({
  m,
  spot,
  multiResort,
  onClose,
}: {
  m: Resort3dMessages;
  spot: ResortSpot;
  multiResort: boolean;
  onClose: () => void;
}) {
  const format = useFormat();

  return (
    <section aria-label={spot.title} className="r3d-floating-card">
      <div className="r3d-card-head">
        <p className="r3d-card-kicker">
          {multiResort ? `${m.spot.title}${m.join}${spot.resortName}` : m.spot.title}
        </p>
        <button
          type="button"
          aria-label={format(m.spot.closeA11y, { title: spot.title })}
          onClick={onClose}
          className="r3d-card-close"
        >
          <Icon name="close" width={18} height={18} />
        </button>
      </div>

      <div className="r3d-spot-hero">
        {spot.photo && (
          <img
            src={spot.photo.url}
            alt={spot.photo.alt}
            lang={spot.lang}
            loading="lazy"
            className="r3d-spot-photo"
          />
        )}
        <h2 lang={spot.lang} className="r3d-card-title" style={{ minWidth: 0 }}>
          {spot.title}
        </h2>
      </div>

      <p lang={spot.lang} className="r3d-spot-body">
        {spot.body}
      </p>

      {spot.href && (
        <a
          href={spot.href}
          target="_blank"
          rel="noopener"
          aria-label={format(m.spot.moreA11y, { title: spot.title, name: spot.resortName })}
          className="r3d-card-link"
          style={{ alignSelf: 'flex-start', marginTop: 4 }}
        >
          {m.spot.more}
          <Icon name="arrow" width={16} height={16} />
        </a>
      )}
    </section>
  );
}
