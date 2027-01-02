import { useState, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  LocateFixed,
  Play,
  Plus,
  Undo2,
  X,
} from 'lucide-react';
import { cx } from '../../cx.ts';
import { formatTemplate } from '../../i18n.tsx';
import type { Resort3dMessages, SupportedLocale } from '../../locales.ts';
import { type DayRoute, type RoutePlace, type RouteStop } from '../../../planner/dayRoute.ts';
import type { DayRouteMessages } from './dayRouteMessages.ts';
import { EntryMark, PanelFooterPortal, poiTitle, SearchInput } from './ResortPanels.tsx';
import {
  filterCatalogEntries,
  legendKeyOf,
  useEntryFormatter,
  type CatalogEntry,
  type ResortPoi,
} from './resortViewTypes.ts';
import { searchLodging } from './StayPanel.tsx';
import {
  roughLength,
  type DayRouteController,
  type PlannedStops,
  type StopProblem,
  type ClosedPiece,
} from './useDayRoute.ts';
import './dayRoute.css';

type NameOf = (id: string) => string;

interface PanelProps {
  d: DayRouteMessages;
  day: DayRouteController;
  /** Where the person stays, when they have said so. */
  stay?: RoutePlace | null;
}

interface NamedProps extends PanelProps {
  /** The name of a run or lift on the map. */
  nameOf: NameOf;
}

const fill = formatTemplate;

function durationText(d: DayRouteMessages, seconds: number): string {
  const total = Math.max(1, Math.round(seconds / 60));
  return total < 60 ? fill(d.minutes, { n: total }) : fill(d.hours, { h: Math.floor(total / 60), n: total % 60 });
}

function Stats({ d, plan }: { d: DayRouteMessages; plan: PlannedStops | null }) {
  const chain = plan?.chain;
  if (!chain || chain.legs.length === 0) return null;
  return (
    <p className="dr-stats">
      {fill(d.stats, {
        lifts: chain.liftCount,
        km: roughLength(chain.distanceM),
        drop: Math.round(chain.dropM / 10) * 10,
        time: durationText(d, chain.durationS),
      })}
    </p>
  );
}

const namedKind = (d: DayRouteMessages, kind: RouteStop['kind'] | ClosedPiece['kind'], name: string): string =>
  name && kind === 'lift' ? fill(d.liftNamed, { name }) : name && kind === 'piste' ? fill(d.runNamed, { name }) : name;

const joined = (names: readonly string[]): string => [...new Set(names.filter(Boolean))].slice(0, 4).join('、');

const listed = (d: DayRouteMessages, pieces: readonly ClosedPiece[], nameOf: NameOf): string =>
  joined(pieces.map(({ id, kind }) => namedKind(d, kind, nameOf(id))));

/** `from` leaves out the ways already behind the rider, `stopsFrom` the stops that are shown elsewhere. */
function ClosedNotice({ d, plan, nameOf, from = 0, stopsFrom = 0 }: { d: DayRouteMessages; plan: PlannedStops | null; nameOf: NameOf; from?: number; stopsFrom?: number }) {
  if (!plan) return null;
  const stops = joined(plan.stops.filter((_, i) => i >= stopsFrom && plan.problems[i] === 'closed').map((stop) => namedKind(d, stop.kind, stop.name)));
  const way = listed(d, [...plan.closedOn.slice(from).flat(), ...plan.closedHome], nameOf);
  const lines = [
    stops ? fill(d.closedStops, { names: stops }) : null,
    way ? fill(d.closedWay, { names: way }) : null,
  ].filter(Boolean);
  return lines.length > 0 ? (
    <div role="status" className="dr-notice">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  ) : null;
}

function Notice({ d, plan, nameOf }: { d: DayRouteMessages; plan: PlannedStops | null; nameOf: NameOf }) {
  const broken = plan?.problems.filter((p) => p === 'gap' || p === 'missing').length ?? 0;
  const text =
    broken > 0
      ? fill(d.problems, { n: broken })
      : plan?.noWayHome
        ? d.noWayHome
        : plan?.chain.usesOff
          ? d.usesOff
          : null;
  return (
    <>
      {text && (
        <p role="status" className="dr-notice">
          {text}
        </p>
      )}
      <ClosedNotice d={d} plan={plan} nameOf={nameOf} />
    </>
  );
}

const problemText = (d: DayRouteMessages, problem: StopProblem): string | null =>
  problem ? d[problem] : null;

/** Asks before something that can't be taken back. Only one question is open at a time. */
function useAsk(d: DayRouteMessages) {
  const [ask, setAsk] = useState<{ text: string; yes: string; run: () => void } | null>(null);
  const box: ReactNode = ask && (
    <div role="alertdialog" aria-label={ask.text} className="dr-ask">
      <p>{ask.text}</p>
      <div className="r3d-action-row">
        <button type="button" className="r3d-btn-secondary" onClick={() => setAsk(null)}>
          {d.cancel}
        </button>
        <button
          type="button"
          className="r3d-btn-primary"
          onClick={() => {
            setAsk(null);
            ask.run();
          }}
        >
          {ask.yes}
        </button>
      </div>
    </div>
  );
  return [box, setAsk] as const;
}

function useStart(d: DayRouteMessages, day: DayRouteController, setAsk: ReturnType<typeof useAsk>[1]) {
  return (route: DayRoute) => {
    const other = day.anyLive;
    if (!other) return day.actions.start(route);
    setAsk({
      text: fill(d.another, { name: other.title }),
      yes: d.replace,
      run: () => day.actions.start(route),
    });
  };
}

// ---------- Choosing stops ----------

/** The chosen stops as a strip that scrolls sideways. Tapping one puts the next stop after it. */
function StopStrip({ day }: Pick<PanelProps, 'day'>) {
  const editing = day.editing!;
  return (
    <ol className="dr-strip">
      {editing.stops.map((stop, i) => (
        <li key={i}>
          <button
            type="button"
            aria-pressed={editing.cursor === i + 1}
            className={cx(
              'dr-chip',
              editing.cursor === i + 1 && 'is-cursor',
              day.planned?.problems[i] && 'has-problem',
            )}
            ref={(el) => {
              if (el && editing.cursor === i + 1) {
                el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
              }
            }}
            onClick={() => day.actions.setCursor(i + 1)}
          >
            <b>{i + 1}</b>
            <EntryMark entry={stop} />
            <span>{day.stopName(stop)}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

function Suggestions({ d, day }: PanelProps) {
  if (day.suggestions.length === 0) return null;
  return (
    <div className="dr-suggest">
      <span>{d.suggest}</span>
      <div className="dr-strip">
        {day.suggestions.map((stop) => (
          <button
            key={stop.ids[0]}
            type="button"
            className="dr-chip is-add"
            onClick={() => day.actions.addId(stop.ids[0])}
          >
            <Plus size={16} aria-hidden />
            <EntryMark entry={stop} />
            <span>{day.stopName(stop)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function EditButtons({ d, day }: PanelProps) {
  const editing = day.editing!;
  const empty = editing.stops.length === 0;
  return (
    <div className="r3d-action-row">
      <button
        type="button"
        className="r3d-btn-secondary dr-icon-btn"
        aria-label={d.undo}
        disabled={!day.canUndo}
        onClick={day.actions.undo}
      >
        <Undo2 size={20} aria-hidden />
      </button>
      <button
        type="button"
        className="r3d-btn-secondary"
        disabled={empty}
        onClick={day.actions.flyPlanned}
      >
        {d.preview}
      </button>
      <button
        type="button"
        className="r3d-btn-primary"
        disabled={empty}
        onClick={day.editsLive ? day.actions.apply : day.actions.save}
      >
        {day.editsLive ? d.apply : d.save}
      </button>
    </div>
  );
}

function EditPeek({ d, day, nameOf }: NamedProps) {
  const editing = day.editing!;
  const before = editing.stops[editing.cursor - 1];
  const inserting = editing.stops.length > 0 && editing.cursor < editing.stops.length;
  return (
    <div className="dr-peek">
      <div className="dr-head">
        <b>{editing.stops.length > 0 ? fill(d.picked, { n: editing.stops.length }) : d.pickHint}</b>
        <button type="button" className="dr-close" aria-label={d.close} onClick={day.actions.cancelEdit}>
          <X size={22} aria-hidden />
        </button>
      </div>
      {editing.stops.length > 0 && <StopStrip day={day} />}
      {inserting && (
        <p className="dr-hint">
          {before ? fill(d.insertAfter, { name: day.stopName(before) }) : d.insertFirst}
        </p>
      )}
      <Notice d={d} plan={day.planned} nameOf={nameOf} />
      <Suggestions d={d} day={day} />
      <Stats d={d} plan={day.planned} />
      <EditButtons d={d} day={day} />
    </div>
  );
}

function StopRow({
  d,
  day,
  stop,
  index,
  problem,
  detail,
  closed,
  state,
  trailing,
  onClick,
}: {
  d: DayRouteMessages;
  day: DayRouteController;
  stop: RouteStop;
  index: number;
  problem: StopProblem;
  detail?: string | null;
  /** What is closed on the way to this stop. */
  closed?: string;
  state?: 'done' | 'now';
  trailing?: ReactNode;
  onClick?: () => void;
}) {
  const body = (
    <>
      <b className="dr-number">{index + 1}</b>
      <EntryMark entry={stop} />
      <span className="r3d-entry-text">
        <span className="r3d-entry-title">{day.stopName(stop)}</span>
        {(problem || detail) && (
          <span className={cx('r3d-entry-detail', problem && 'is-problem')}>
            {problemText(d, problem) ?? detail}
          </span>
        )}
        {closed && <span className="r3d-entry-detail is-problem">{fill(d.closedVia, { names: closed })}</span>}
      </span>
    </>
  );
  return (
    <li className={cx('dr-row', state && `is-${state}`)} aria-current={state === 'now' ? 'step' : undefined}>
      {onClick ? (
        <button type="button" className="dr-row-main" onClick={onClick}>
          {body}
        </button>
      ) : (
        <div className="dr-row-main">{body}</div>
      )}
      {trailing}
    </li>
  );
}

/** The named runs on the way to a stop, so that nobody is surprised by them. */
function viaText(d: DayRouteMessages, plan: PlannedStops | null, index: number, nameOf: (id: string) => string) {
  const names = [
    ...new Set(
      (plan?.chain.legs[index]?.connect ?? [])
        .filter((step) => step.id && !plan?.closedOn[index]?.some(({ id }) => id === step.id) && (step.kind === 'lift' || step.metres >= 80))
        .map((step) => nameOf(step.id!))
        .filter(Boolean),
    ),
  ];
  return names.length > 0 ? fill(d.via, { names: names.slice(0, 4).join('、') }) : null;
}

interface TabProps extends NamedProps {
  m: Resort3dMessages;
  entries: CatalogEntry[];
  /** Places to eat that can be reached on skis. */
  places: readonly ResortPoi[];
  locale: SupportedLocale;
  regions: string[];
  legendOff: readonly string[];
}

function EditTab({ m, d, day, stay, entries, places, locale, regions, legendOff, nameOf }: TabProps) {
  const editing = day.editing!;
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<number | null>(null);
  const { name, describe } = useEntryFormatter(m, regions);
  const found = query.trim()
    ? filterCatalogEntries(entries, 'both', { query, region: null, level: null, lift: null })
        .filter((entry) => entry.name && !legendOff.includes(legendKeyOf(entry)))
        // One row for a run, however many pieces the map keeps it in
        .filter((entry, i, all) => all.findIndex((e) => e.kind === entry.kind && e.name === entry.name) === i)
        .slice(0, 12)
    : [];
  const eat = query.trim() ? searchLodging(places, query).slice(0, 6) : [];

  return (
    <div className="dr-tab">
      <div className="dr-head">
        <h3>{day.editsLive ? d.change : editing.routeId ? d.edit : d.new}</h3>
        <button type="button" className="md-text-btn" onClick={day.actions.cancelEdit}>
          {d.close}
        </button>
      </div>
      {!day.editsLive && (
        <input
          className="r3d-search-input"
          value={editing.name}
          placeholder={d.name}
          aria-label={d.name}
          maxLength={60}
          onChange={(event) => day.actions.setName(event.target.value)}
        />
      )}
      <Stats d={d} plan={day.planned} />
      <Notice d={d} plan={day.planned} nameOf={nameOf} />
      {stay && (
        <div className="dr-ends">
          {!day.editsLive && (
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(editing.start)}
              className="md-row"
              onClick={() => day.actions.setEnds({ start: editing.start ? null : stay, end: editing.end })}
            >
              <span>{d.fromStay}</span>
              <span aria-hidden="true" className={cx('md-switch', editing.start && 'is-on')} />
            </button>
          )}
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(editing.end)}
            className="md-row"
            onClick={() => day.actions.setEnds({ start: editing.start, end: editing.end ? null : stay })}
          >
            <span>{d.toStay}</span>
            <span aria-hidden="true" className={cx('md-switch', editing.end && 'is-on')} />
          </button>
        </div>
      )}
      {editing.stops.length === 0 ? (
        <p className="dr-hint">{d.pickHint}</p>
      ) : (
        <ol className="dr-list">
          {(day.planned?.stops ?? editing.stops).map((stop, i) => (
            <StopRow
              key={i}
              d={d}
              day={day}
              stop={stop}
              index={i}
              problem={day.planned?.problems[i] ?? null}
              detail={viaText(d, day.planned, i, nameOf)}
              closed={listed(d, day.planned?.closedOn[i] ?? [], nameOf)}
              state={editing.cursor === i + 1 ? 'now' : undefined}
              onClick={() => setPicked(picked === i ? null : i)}
              trailing={
                <>
                  <button
                    type="button"
                    className="dr-remove"
                    aria-label={fill(d.takeOut, { name: day.stopName(stop) })}
                    onClick={() => {
                      day.actions.removeAt(i);
                      setPicked(null);
                    }}
                  >
                    <X size={20} aria-hidden />
                  </button>
                  {picked === i && (
                    <div className="dr-row-tools">
                      <button
                        type="button"
                        aria-label={d.up}
                        disabled={i === 0}
                        onClick={() => {
                          day.actions.move(i, -1);
                          setPicked(i - 1);
                        }}
                      >
                        <ArrowUp size={20} aria-hidden />
                      </button>
                      <button
                        type="button"
                        aria-label={d.down}
                        disabled={i === editing.stops.length - 1}
                        onClick={() => {
                          day.actions.move(i, 1);
                          setPicked(i + 1);
                        }}
                      >
                        <ArrowDown size={20} aria-hidden />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          day.actions.setCursor(i + 1);
                          setPicked(null);
                        }}
                      >
                        {d.insertHere}
                      </button>
                      {i < editing.stops.length - 1 && (
                        <button type="button" onClick={() => day.actions.clearAfter(i + 1)}>
                          {d.clearAfter}
                        </button>
                      )}
                    </div>
                  )}
                </>
              }
            />
          ))}
        </ol>
      )}
      <SearchInput value={query} onChange={setQuery} placeholder={d.search} />
      {found.length + eat.length > 0 ? (
        <ul className="r3d-entry-list">
          {found.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                className="r3d-entry-row"
                onClick={() => {
                  day.actions.addId(entry.id, false);
                  setQuery('');
                }}
              >
                <EntryMark entry={entry} />
                <span className="r3d-entry-text">
                  <span className="r3d-entry-title">{name(entry)}</span>
                  <span className="r3d-entry-detail">{describe(entry, true)}</span>
                </span>
                <Plus size={20} aria-hidden />
              </button>
            </li>
          ))}
          {eat.map((poi) => (
            <li key={poi.id}>
              <button
                type="button"
                className="r3d-entry-row"
                onClick={() => {
                  const title = poiTitle(poi, locale) ?? m.dining.title;
                  day.actions.addPlace({ id: poi.id, name: title, lat: poi.lat, lon: poi.lon }, true);
                  setQuery('');
                }}
              >
                <EntryMark entry={{ kind: 'place', level: 0 }} />
                <span className="r3d-entry-text">
                  <span className="r3d-entry-title">{poiTitle(poi, locale)}</span>
                  <span className="r3d-entry-detail">
                    {poi.dining?.types.map((type) => m.dining.meal[type]).join(m.dining.mealJoin) || m.dining.title}
                  </span>
                </span>
                <Plus size={20} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <Suggestions d={d} day={day} />
      )}
      <PanelFooterPortal>
        {day.editsLive && (
          <button type="button" className="r3d-btn-secondary" disabled={editing.stops.length === 0} onClick={day.actions.saveAsNew}>
            {d.saveAsNew}
          </button>
        )}
        <EditButtons d={d} day={day} />
      </PanelFooterPortal>
    </div>
  );
}

// ---------- A saved route ----------

function RouteButtons({ d, day, onStart }: PanelProps & { onStart: (route: DayRoute) => void }) {
  const route = day.opened!;
  return (
    <div className="r3d-action-row dr-go">
      <button
        type="button"
        className="r3d-btn-secondary"
        onClick={day.isGuest ? day.actions.keepGuest : () => day.actions.editRoute(route)}
      >
        {day.isGuest ? d.save : d.edit}
      </button>
      <button type="button" className="r3d-btn-secondary" onClick={day.actions.flyPlanned}>
        {d.preview}
      </button>
      <button type="button" className="r3d-btn-primary" onClick={() => onStart(route)}>
        <Play size={18} aria-hidden />
        {d.start}
      </button>
    </div>
  );
}

function RoutePeek({ d, day, nameOf }: NamedProps) {
  const [askBox, setAsk] = useAsk(d);
  const start = useStart(d, day, setAsk);
  return (
    <div className="dr-peek">
      <div className="dr-head">
        <b>{day.opened!.name}</b>
        <button type="button" className="dr-close" aria-label={d.close} onClick={day.actions.toList}>
          <X size={22} aria-hidden />
        </button>
      </div>
      <Stats d={d} plan={day.planned} />
      <Notice d={d} plan={day.planned} nameOf={nameOf} />
      {askBox || <RouteButtons d={d} day={day} onStart={start} />}
    </div>
  );
}

function RouteTabView({ d, day, nameOf }: NamedProps) {
  const [askBox, setAsk] = useAsk(d);
  const start = useStart(d, day, setAsk);
  const route = day.opened!;
  return (
    <div className="dr-tab">
      <div className="dr-head">
        <h3>{route.name}</h3>
        <button type="button" className="md-text-btn" onClick={day.actions.toList}>
          {d.close}
        </button>
      </div>
      <Stats d={d} plan={day.planned} />
      <Notice d={d} plan={day.planned} nameOf={nameOf} />
      <ol className="dr-list">
        {(day.planned?.stops ?? route.stops).map((stop, i) => (
          <StopRow
            key={i}
            d={d}
            day={day}
            stop={stop}
            index={i}
            problem={day.planned?.problems[i] ?? null}
            detail={viaText(d, day.planned, i, nameOf)}
            closed={listed(d, day.planned?.closedOn[i] ?? [], nameOf)}
          />
        ))}
      </ol>
      {!day.isGuest && (
        <button
          type="button"
          className="dr-danger"
          onClick={() =>
            setAsk({
              text: fill(d.removeAsk, { name: route.name }),
              yes: d.remove,
              run: () => day.actions.removeRoute(route.id),
            })
          }
        >
          {d.remove}
        </button>
      )}
      <PanelFooterPortal>{askBox || <RouteButtons d={d} day={day} onStart={start} />}</PanelFooterPortal>
    </div>
  );
}

// ---------- While skiing ----------

export function LiveNow({ d, day, nameOf }: NamedProps) {
  const live = day.live!;
  const { route, progress, plan, base, connecting } = live;
  const stop = plan?.stops[progress.leg] ?? route.stops[route.at];
  const next = route.stops[route.at + 1];
  const problem = plan?.problems[progress.leg] ?? null;
  const nextProblem = plan?.problems[progress.leg + 1] ?? null;
  const status = progress.finished
    ? null
    : live.hasFix
      ? progress.off === null
        ? fill(live.onTheWay ? d.toStart : d.toGo, { d: roughLength(live.leftM) })
        : null
      : live.denied
        ? d.noPermission
        : d.noFix;
  return (
    <>
      <div className="dr-now">
        <b className="dr-number is-now">{base + progress.leg + 1}</b>
        <EntryMark entry={stop} />
        <span className="dr-now-text">
          <strong>{progress.finished ? d.done : day.stopName(stop)}</strong>
          <span>
            {[
              connecting && !progress.finished ? fill(d.goTo, { name: connecting.name }) : null,
              status,
            ]
              .filter(Boolean)
              .join(' · ')}
            {problem && !progress.finished && <em>{problemText(d, problem)}</em>}
          </span>
        </span>
      </div>
      {!progress.finished && (
        <p className="dr-next">
          {next ? fill(d.next, { name: day.stopName(next) }) : route.end ? d.lastThenStay : d.last}
          {next && nextProblem && <em>{problemText(d, nextProblem)}</em>}
        </p>
      )}
      {!progress.finished && <ClosedNotice d={d} plan={plan} nameOf={nameOf} from={progress.leg} stopsFrom={progress.leg + 2} />}
      {progress.off !== null && !progress.finished && (
        <div role="alert" className="dr-off">
          <span>{fill(d.off, { d: roughLength(progress.off) })}</span>
          <button type="button" onClick={day.actions.rejoin}>
            {d.rejoin}
          </button>
        </div>
      )}
    </>
  );
}

function LiveButtons({ d, day }: PanelProps) {
  const live = day.live!;
  return (
    <div className="r3d-action-row">
      <button type="button" className="r3d-btn-secondary dr-icon-btn" aria-label={d.where} onClick={day.actions.where}>
        <LocateFixed size={22} aria-hidden />
      </button>
      <button type="button" className="r3d-btn-secondary" onClick={day.actions.change}>
        {d.change}
      </button>
      {live.progress.finished || live.route.at >= live.route.stops.length - 1 ? (
        <button type="button" className="r3d-btn-primary" onClick={day.actions.end}>
          {d.end}
        </button>
      ) : (
        <button
          type="button"
          className="r3d-btn-primary"
          onClick={() => day.actions.goTo(live.route.at + 1)}
        >
          {d.skip}
          <ChevronRight size={20} aria-hidden />
        </button>
      )}
    </div>
  );
}

function LiveTab({ d, day, nameOf }: NamedProps) {
  const [askBox, setAsk] = useAsk(d);
  const live = day.live!;
  const { route, base, plan } = live;
  return (
    <div className="dr-tab">
      <div className="dr-head">
        <h3>{route.title}</h3>
        <button
          type="button"
          className="md-text-btn"
          onClick={() => setAsk({ text: d.endAsk, yes: d.end, run: day.actions.end })}
        >
          {d.end}
        </button>
      </div>
      <LiveNow d={d} day={day} nameOf={nameOf} />
      <ol className="dr-list">
        {route.stops.map((stop, i) => (
          <StopRow
            key={i}
            d={d}
            day={day}
            stop={stop}
            index={i}
            problem={i >= base ? (plan?.problems[i - base] ?? null) : null}
            detail={i >= base ? viaText(d, plan, i - base, nameOf) : null}
            closed={i >= Math.max(base, route.at) ? listed(d, plan?.closedOn[i - base] ?? [], nameOf) : undefined}
            state={i < route.at ? 'done' : i === route.at ? 'now' : undefined}
            trailing={
              i === route.at ? null : (
                <button type="button" className="dr-from-here" onClick={() => day.actions.goTo(i)}>
                  {d.fromHere}
                </button>
              )
            }
          />
        ))}
      </ol>
      <PanelFooterPortal>{askBox || <LiveButtons d={d} day={day} />}</PanelFooterPortal>
    </div>
  );
}

// ---------- The list ----------

function ListTab({ d, day }: PanelProps) {
  const waiting = day.draft && day.draft.stops.length > 0 ? day.draft : null;
  return (
    <div className="dr-tab">
      {day.live && (
        <button type="button" className="dr-live-row" onClick={day.openLive}>
          <span>
            <b>{d.live}</b>
            {day.live.route.now}
          </span>
          <ChevronRight size={22} aria-hidden />
        </button>
      )}
      {waiting && (
        <div className="dr-draft">
          <span>
            <b>{waiting.name || waiting.stops.map(day.stopName).slice(0, 3).join(' → ')}</b>
            {d.unsaved} · {fill(d.picked, { n: waiting.stops.length })}
          </span>
          <div className="r3d-action-row">
            <button type="button" className="r3d-btn-secondary" onClick={day.actions.discardDraft}>
              {d.discard}
            </button>
            <button type="button" className="r3d-btn-primary" onClick={day.actions.resumeDraft}>
              {d.resume}
            </button>
          </div>
        </div>
      )}
      {day.routes.length === 0 && !waiting && <p className="dr-hint">{d.empty}</p>}
      {day.routes.length > 0 && (
        <ul className="r3d-entry-list">
          {day.routes.map((route) => (
            <li key={route.id}>
              <button type="button" className="r3d-entry-row" onClick={() => day.actions.openRoute(route.id)}>
                <span className="r3d-entry-text">
                  <span className="r3d-entry-title">{route.name}</span>
                  <span className="r3d-entry-detail">{route.stops.map(day.stopName).join(' → ')}</span>
                </span>
                <ChevronRight size={20} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {!waiting && (
        <PanelFooterPortal>
          <button type="button" className="r3d-btn-primary dr-new" onClick={day.actions.newRoute}>
            <Plus size={20} aria-hidden />
            {d.new}
          </button>
        </PanelFooterPortal>
      )}
    </div>
  );
}

/** Half-open drawer. Null when this tool has nothing to show there. */
export function dayRoutePeek(props: NamedProps): ReactNode {
  const { day, d } = props;
  if (day.view === 'edit') return <EditPeek {...props} />;
  if (day.view === 'route') return <RoutePeek {...props} />;
  if (day.view === 'live') {
    return (
      <div className="dr-peek">
        <LiveNow {...props} />
        <LiveButtons d={d} day={day} />
      </div>
    );
  }
  return null;
}

export function DayRouteTab(props: TabProps) {
  const { day } = props;
  if (day.view === 'edit') return <EditTab {...props} />;
  if (day.view === 'route') return <RouteTabView {...props} />;
  if (day.view === 'live') return <LiveTab {...props} />;
  return <ListTab {...props} />;
}
