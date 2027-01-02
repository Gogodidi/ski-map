import { useEffect, useMemo, useRef, useState } from 'react';
import { Flag, LocateFixed, Users } from 'lucide-react';
import {
  ensureSkiResortBridge,
  type BridgeLocation,
  type BridgeTeam,
  type BridgeTeamMember,
  type BridgeTeammate,
} from '../../../core/androidBridge.ts';
import {
  SOS_COLOR,
  TEAMMATE_AGE_REFRESH_MS,
  teammateAge,
  teammatePinColor,
} from '../../../core/teammateAge.ts';
import { createTeammateAvatar } from '../../../core/teammateAvatar.ts';
import { haversineDistanceM } from '../../../planner/reliveTrackProcessor.ts';
import { cx } from '../../cx.ts';
import { useFormat, useLocale } from '../../i18n.tsx';
import type { Resort3dMessages } from '../../locales.ts';

export interface TeamRow {
  member: BridgeTeamMember;
  /** Where they are; only while they record, or call for help. */
  at: BridgeTeammate | null;
  sos: boolean;
  metres: number | null;
}

/** Calls for help first, then whoever shares their position with the nearest on top, then the others. */
export function teamRows(
  team: BridgeTeam,
  teammates: readonly BridgeTeammate[],
  me: BridgeLocation | null,
): TeamRow[] {
  const positions = new Map(teammates.map((t) => [t.id, t]));
  const rows = team.members.map((member): TeamRow => {
    const at = positions.get(member.id) ?? null;
    return {
      member,
      at,
      sos: Boolean(member.sos || at?.sos),
      metres: at && me ? haversineDistanceM(me.lat, me.lon, at.lat, at.lon) : null,
    };
  });
  const rank = (row: TeamRow) => (row.sos ? 0 : row.at ? 1 : 2);
  return rows.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.metres ?? Infinity) - (b.metres ?? Infinity) ||
      a.member.name.localeCompare(b.member.name),
  );
}

export interface TeamSummary {
  inTeam: boolean;
  /** How many teammates can be seen on the map now. */
  sharing: number;
  sos: boolean;
}

/** For the button on the map. Changes only when what it shows does, not with every GPS fix. */
export function useTeamSummary(): TeamSummary {
  const [summary, setSummary] = useState<TeamSummary>({ inTeam: false, sharing: 0, sos: false });
  useEffect(
    () =>
      ensureSkiResortBridge().subscribe(({ team, teammates, userLocation }) => {
        const rows = team ? teamRows(team, teammates, userLocation) : [];
        const next = {
          inTeam: team !== null,
          sharing: rows.filter((row) => row.at).length,
          sos: rows.some((row) => row.sos),
        };
        setSummary((prev) =>
          prev.inTeam === next.inTeam && prev.sharing === next.sharing && prev.sos === next.sos ? prev : next,
        );
      }),
    [],
  );
  return summary;
}

export function MapTeamButton({
  m,
  summary,
  open,
  onClick,
}: {
  m: Resort3dMessages;
  summary: TeamSummary;
  open: boolean;
  onClick: () => void;
}) {
  const format = useFormat();
  const label = summary.sos
    ? `${m.team.title}, SOS`
    : summary.sharing > 0
      ? `${m.team.title}, ${format(m.team.sharing, { count: summary.sharing })}`
      : m.team.title;
  return (
    <button
      type="button"
      className={cx('mc-btn', open && 'is-active')}
      aria-label={label}
      aria-expanded={open}
      onClick={onClick}
    >
      <Users size={24} aria-hidden />
      {(summary.sos || summary.sharing > 0) && (
        <span aria-hidden="true" className={cx('mc-badge', summary.sos && 'is-sos')}>
          {summary.sos ? 'SOS' : summary.sharing}
        </span>
      )}
    </button>
  );
}

function Avatar({ color, avatar, name }: { color: string; avatar?: string; name: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    // The pin on the map draws the same picture, so the two are recognised as one person
    if (avatar) ref.current?.replaceChildren(createTeammateAvatar(color, avatar));
  }, [color, avatar]);
  return avatar ? (
    <span key="picture" ref={ref} aria-hidden="true" className="tm-avatar" />
  ) : (
    <span key="letter" aria-hidden="true" className="tm-avatar is-letter" style={{ backgroundColor: color }}>
      {Array.from(name.trim())[0] ?? ''}
    </span>
  );
}

/** Who is in the team, and where they are. A tap moves the map to them. */
export function TeamPage({
  m,
  onShow,
  onMeet,
  onOpenTeam,
}: {
  m: Resort3dMessages;
  onShow: (mate: BridgeTeammate) => void;
  onMeet?: () => void;
  /** The app's own team page: create, join or invite. */
  onOpenTeam?: () => void;
}) {
  const format = useFormat();
  const locale = useLocale();
  const [{ team, teammates, me }, setState] = useState<{
    team: BridgeTeam | null;
    teammates: BridgeTeammate[];
    me: BridgeLocation | null;
  }>({ team: null, teammates: [], me: null });
  useEffect(
    () =>
      ensureSkiResortBridge().subscribe((state) =>
        setState({ team: state.team, teammates: state.teammates, me: state.userLocation }),
      ),
    [],
  );
  // Without a connection nothing new arrives, and "now" must still turn into "5 min ago"
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((n) => n + 1), TEAMMATE_AGE_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);
  const rows = useMemo(() => (team ? teamRows(team, teammates, me) : []), [team, teammates, me]);

  if (!team || rows.length === 0) {
    return (
      <div className="md-groups st-page">
        <p className="st-intro">{team ? m.team.alone : m.team.none}</p>
        {onOpenTeam && (
          <button type="button" className="ll-btn is-primary st-map-btn" onClick={onOpenTeam}>
            <Users size={20} aria-hidden />
            {team ? m.team.invite : m.team.join}
          </button>
        )}
      </div>
    );
  }

  const distance = (metres: number) =>
    metres < 1000
      ? format(m.team.metres, { value: Math.round(metres / 10) * 10 })
      : format(m.team.km, { value: (metres / 1000).toFixed(metres < 10_000 ? 1 : 0) });

  return (
    <div className="md-groups st-page">
      <section>
        <h3 className="md-group-title">
          {[team.name, format(m.team.sharing, { count: rows.filter((row) => row.at).length })]
            .filter(Boolean)
            .join(' · ')}
        </h3>
        <div className="md-group">
          {rows.map(({ member, at, sos, metres }) => {
            const age = at && teammateAge(at.updatedAt, Date.now(), locale);
            const detail = [
              sos && 'SOS',
              age ? age.text : m.team.notSharing,
              metres !== null && distance(metres),
            ]
              .filter(Boolean)
              .join(' · ');
            const content = (
              <>
                <Avatar
                  color={at ? teammatePinColor({ ...member, sos }, Boolean(age?.stale)) : sos ? SOS_COLOR : member.color || '#7c3aed'}
                  avatar={member.avatar}
                  name={member.name}
                />
                <span className="tm-text">
                  <b>{member.name}</b>
                  <span>{detail}</span>
                </span>
                {at && <LocateFixed size={20} aria-hidden className="tm-go" />}
              </>
            );
            const className = cx('md-row tm-row', sos && 'is-sos', !at && 'is-away');
            return at ? (
              <button key={member.id} type="button" className={className} onClick={() => onShow(at)}>
                {content}
              </button>
            ) : (
              <div key={member.id} className={className}>
                {content}
              </div>
            );
          })}
        </div>
      </section>
      <p className="st-intro">{m.team.note}</p>
      {onMeet && (
        <button type="button" className="ll-btn st-map-btn" onClick={onMeet}>
          <Flag size={20} aria-hidden />
          {m.team.meet}
        </button>
      )}
    </div>
  );
}
