import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  closingTimeFor,
  computeLastLiftStatus,
  extractReturnBaseCandidates,
  extractStartPointCandidates,
  findNearestStartCandidate,
  formatMinutesHHmm,
  parseHHmmToMinutes,
  savedClosingMinutes,
  type LiftHours,
  type ResortRunLike,
} from '../../src/planner/lastLift.ts';
import { I18nProvider } from '../../src/ui/i18n.tsx';
import { MESSAGES } from '../../src/ui/locales.ts';
import {
  LastLiftPanel,
  useLastLift,
  type LastLiftViewerLike,
} from '../../src/ui/resort/LastLiftPanel.tsx';

const SAMPLE_RUNS: ResortRunLike[] = [
  {
    id: 'lift-gondola',
    kind: 'lift',
    name: 'Adam Gondola',
    top: 1400,
    bottom: 770,
    seconds: 480,
    start: { lat: 36.701, lon: 137.835 },
    end: { lat: 36.703, lon: 137.812 },
  },
  {
    id: 'lift-grat',
    kind: 'lift',
    name: 'Grat Quad',
    top: 1830,
    bottom: 1680,
    seconds: 300,
    start: { lat: 36.705, lon: 137.802 },
    end: { lat: 36.707, lon: 137.795 },
  },
  {
    id: 'piste-riesen',
    kind: 'piste',
    name: 'Riesen Slalom',
    level: 2,
    top: 1680,
    bottom: 800,
    start: { lat: 36.704, lon: 137.805 },
    end: { lat: 36.701, lon: 137.834 },
  },
  {
    id: 'road-148',
    kind: 'piste',
    name: 'Route 148',
    level: 5,
    top: 720,
    bottom: 700,
    start: { lat: 36.7, lon: 137.85 },
    end: { lat: 36.71, lon: 137.85 },
  },
];

describe('lastLift math', () => {
  it('extracts sorted base lift stations (lowest first) and excludes roads/trails from starts', () => {
    const bases = extractReturnBaseCandidates(SAMPLE_RUNS);
    expect(bases.map((b) => b.id)).toEqual(['lift-gondola', 'lift-grat']);
    expect(bases[0].elevationM).toBe(770);

    const starts = extractStartPointCandidates(SAMPLE_RUNS);
    expect(starts.map((s) => s.id)).toEqual(['lift-grat', 'piste-riesen', 'lift-gondola']);
    expect(starts.some((s) => s.id === 'road-148')).toBe(false);
  });

  it('finds nearest start candidate to user GPS within range', () => {
    const starts = extractStartPointCandidates(SAMPLE_RUNS);
    const nearGrat = findNearestStartCandidate(starts, 36.7071, 137.7951);
    expect(nearGrat?.id).toBe('lift-grat');

    const tooFar = findNearestStartCandidate(starts, 35.68, 139.77);
    expect(tooFar).toBeNull();
  });

  it('computes safe / caution / urgent / missed urgency tiers accurately', () => {
    // 14:30 -> 16:00 closing (90m remaining), 15m return -> +75m buffer => safe
    const safe = computeLastLiftStatus({
      nowMinutes: 14 * 60 + 30,
      closingMinutes: 16 * 60,
      routeSeconds: 900,
      steps: [{ kind: 'piste' }, { kind: 'lift' }],
    });
    expect(safe.urgency).toBe('safe');
    expect(safe.bufferMinutes).toBe(75);
    expect(safe.liftCount).toBe(1);
    expect(safe.pisteCount).toBe(1);

    // 15:30 -> 16:00 (30m remaining), 15m return -> +15m buffer => caution
    const caution = computeLastLiftStatus({
      nowMinutes: 15 * 60 + 30,
      closingMinutes: 16 * 60,
      routeSeconds: 900,
    });
    expect(caution.urgency).toBe('caution');
    expect(caution.bufferMinutes).toBe(15);

    // 15:40 -> 16:00 (20m remaining), 15m return -> +5m buffer => urgent
    const urgent = computeLastLiftStatus({
      nowMinutes: 15 * 60 + 40,
      closingMinutes: 16 * 60,
      routeSeconds: 900,
    });
    expect(urgent.urgency).toBe('urgent');
    expect(urgent.bufferMinutes).toBe(5);

    // 15:52 -> 16:00 (8m remaining), 15m return -> -7m buffer => missed
    const missed = computeLastLiftStatus({
      nowMinutes: 15 * 60 + 52,
      closingMinutes: 16 * 60,
      routeSeconds: 900,
    });
    expect(missed.urgency).toBe('missed');
    expect(missed.bufferMinutes).toBe(-7);
  });

  it('formats and parses HH:mm time strings cleanly', () => {
    expect(formatMinutesHHmm(16 * 60 + 30)).toBe('16:30');
    expect(parseHHmmToMinutes('16:30')).toBe(990);
    expect(parseHHmmToMinutes('25:00')).toBeNull();
  });
});

describe('closing time', () => {
  const open = (closesAt?: number): LiftHours => ({ status: 'open', closesAt });

  it('uses the first lift to close among those on the way', () => {
    const hours = { a: open(990), b: open(935), other: open(900) };
    expect(closingTimeFor(['a', 'b'], hours, null)).toMatchObject({ minutes: 935, kind: 'official', first: { id: 'b' } });
  });

  it('is an estimate, never later than 16:00, while one lift has no hours', () => {
    expect(closingTimeFor(['a', 'b'], { a: open(990) }, null)).toMatchObject({ minutes: 960, kind: 'estimate' });
    expect(closingTimeFor(['a', 'b'], { a: open(915) }, null)).toMatchObject({ minutes: 915, kind: 'estimate' });
    expect(closingTimeFor([], {}, null)).toMatchObject({ minutes: 960, kind: 'estimate' });
  });

  it('tells a lift that is stopped now from one that is done for the day', () => {
    expect(closingTimeFor(['a'], { a: { status: 'closed', closesAt: 990 } }, null).stoppedId).toBe('a');
    expect(closingTimeFor(['a'], { a: { status: 'closed', closesAt: 990, over: true } }, null).stoppedId).toBeNull();
  });

  it('takes a saved 16:00 from older versions for the default that it was', () => {
    expect(savedClosingMinutes({ closingMinutes: 960 })).toBeNull();
    expect(savedClosingMinutes({ closingMinutes: 1230 })).toBe(1230);
    expect(savedClosingMinutes({ closingMinutes: 960, closingChosen: true })).toBe(960);
  });
});

function LastLiftHarness({
  viewer,
  onConvert,
  hours,
}: {
  viewer: LastLiftViewerLike;
  hours?: Record<string, LiftHours>;
  onConvert: (title: string, steps: unknown[]) => void;
}) {
  const ctrl = useLastLift({
    resortId: 'hakuba-happo-one',
    resortName: '白馬八方尾根',
    viewer,
    ready: true,
    hours,
    onConvertToNavigation: onConvert,
  });
  return (
    <div>
      <button type="button" onClick={ctrl.toggleOpen}>
        open-last-lift
      </button>
      <I18nProvider locale="zh-TW" messages={MESSAGES['zh-TW']}>
        <LastLiftPanel controller={ctrl} m={MESSAGES['zh-TW'].resort3d.lastLift} />
      </I18nProvider>
    </div>
  );
}

describe('LastLiftPanel UI & i18n', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('has complete lastLift translations across zh-TW, ja, and en', () => {
    for (const loc of ['zh-TW', 'ja', 'en', 'fr'] as const) {
      expect(MESSAGES[loc].resort3d.tools.lastLift.length).toBeGreaterThan(0);
      for (const [k, v] of Object.entries(MESSAGES[loc].resort3d.lastLift)) {
        expect(typeof v, `${loc}.${k}`).toBe('string');
        expect(v.trim().length, `${loc}.${k}`).toBeGreaterThan(0);
      }
    }
  });

  it('plans return route, previews on 3D map, and converts to navigation', () => {
    const setPlanMock = vi.fn();
    const convertMock = vi.fn();
    const viewer: LastLiftViewerLike = {
      runs: () => SAMPLE_RUNS,
      planRoute: vi.fn(() => ({
        steps: [
          { kind: 'piste', id: 'piste-riesen' },
          { kind: 'lift', id: 'lift-gondola' },
        ],
        durationS: 840, // 14 min
        distanceM: 3200,
      })),
      setPlan: setPlanMock,
    };

    render(<LastLiftHarness viewer={viewer} onConvert={convertMock} />);
    fireEvent.click(screen.getByText('open-last-lift'));

    const m = MESSAGES['zh-TW'].resort3d.lastLift;
    expect(screen.getAllByText(/14 min/).length).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getByRole('button', { name: m.showRouteBtn }));
    expect(setPlanMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: m.startNavBtn }));
    expect(convertMock).toHaveBeenCalledTimes(1);
    expect(convertMock.mock.calls[0][0]).toContain('Adam Gondola');
  });

  it('plans return route from top station (end) to bottom station (start) of the same gondola on single-lift resorts', () => {
    const singleGondola: ResortRunLike[] = [SAMPLE_RUNS[0]];
    const planRouteMock = vi.fn(() => ({
      steps: [{ kind: 'piste', id: 'piste-down' }],
      durationS: 600,
      distanceM: 2100,
    }));
    const viewer: LastLiftViewerLike = {
      runs: () => singleGondola,
      planRoute: planRouteMock,
      setPlan: vi.fn(),
    };

    render(<LastLiftHarness viewer={viewer} onConvert={vi.fn()} />);
    fireEvent.click(screen.getByText('open-last-lift'));

    expect(planRouteMock).toHaveBeenCalledWith(
      'lift-gondola',
      'lift-gondola',
      expect.objectContaining({ fromAt: 'end', toAt: 'start' }),
    );
    expect(screen.getAllByText(/10 min/).length).toBeGreaterThanOrEqual(2);
  });

  describe('at 16:05', () => {
    const m = MESSAGES['zh-TW'].resort3d.lastLift;
    const viewer: LastLiftViewerLike = {
      runs: () => SAMPLE_RUNS,
      planRoute: () => ({ steps: [{ kind: 'lift', id: 'lift-grat' }], durationS: 300 }),
    };
    const open = (hours?: Record<string, LiftHours>) => {
      render(<LastLiftHarness viewer={viewer} onConvert={vi.fn()} hours={hours} />);
      fireEvent.click(screen.getByText('open-last-lift'));
      return screen.getByRole('status').textContent ?? '';
    };
    beforeEach(() => {
      vi.useFakeTimers({ now: new Date('2027-01-02T16:05:00+09:00') });
    });
    afterEach(() => vi.useRealTimers());

    it('counts down to the published time and names the lift', () => {
      const hero = open({ 'lift-grat': { status: 'open', closesAt: 990 } });
      expect(hero).toContain('25 min');
      expect(hero).toContain('16:30');
      expect(hero).not.toContain(m.closedNow);
      expect(screen.getByText('官網公布：Grat Quad 今天 16:30 關。')).toBeTruthy();
    });

    it('does not claim that lifts have closed when nobody published a time', () => {
      open();
      expect(screen.getByText(m.closedMaybe)).toBeTruthy();
      expect(screen.queryByText(m.closedNow)).toBeNull();
      expect(screen.getByText(/16:00 是估計的/)).toBeTruthy();
    });

    it('shows no time left for a lift that is not running', () => {
      const hero = open({ 'lift-grat': { status: 'closed', closesAt: 990 } });
      expect(hero).toContain(m.notRunning);
      expect(hero).not.toContain('25 min');
    });

    it('warns when the lift closes before the time that someone set', () => {
      open({ 'lift-grat': { status: 'open', closesAt: 990 } });
      fireEvent.click(screen.getByRole('button', { name: '17:00' }));
      expect(screen.getByText(/比你設定的早/)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: m.closingAuto }));
      expect(screen.queryByText(/比你設定的早/)).toBeNull();
    });
  });
});
