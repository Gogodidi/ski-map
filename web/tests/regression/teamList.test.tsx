import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ensureSkiResortBridge } from '../../src/core/androidBridge.ts';
import { I18nProvider } from '../../src/ui/i18n.tsx';
import { MESSAGES } from '../../src/ui/locales.ts';
import { MapTeamButton, TeamPage, useTeamSummary } from '../../src/ui/resort/view/TeamPanel.tsx';

const m = MESSAGES['zh-TW'].resort3d;
const bridge = ensureSkiResortBridge();
const wrap = (ui: React.ReactNode) =>
  render(
    <I18nProvider locale="zh-TW" messages={MESSAGES['zh-TW']}>
      {ui}
    </I18nProvider>,
  );
const team = {
  name: 'Les Arcs',
  members: [
    { id: 'off', name: 'Ann' },
    { id: 'far', name: 'Ben' },
    { id: 'near', name: 'Cat' },
    { id: 'help', name: 'Dan', sos: true },
  ],
};
const share = () => {
  const updatedAt = Date.now();
  bridge.setUserLocation({ lat: 45.57, lon: 6.8 });
  bridge.setTeam(team);
  bridge.setTeammates([
    { id: 'far', name: 'Ben', lat: 45.6, lon: 6.8, updatedAt },
    { id: 'near', name: 'Cat', lat: 45.575, lon: 6.8, updatedAt: updatedAt - 5 * 60_000 },
  ]);
};

afterEach(() => {
  act(() => {
    bridge.setTeam(null);
    bridge.setTeammates([]);
    bridge.setUserLocation(null);
  });
});

describe('team list on the map', () => {
  it('lists calls for help first, then the nearest, then who shares nothing', () => {
    share();
    const { container } = wrap(<TeamPage m={m} onShow={vi.fn()} />);
    const rows = [...container.querySelectorAll('.tm-text')].map((el) => el.textContent);
    expect(rows).toEqual([
      'DanSOS · 沒有分享位置',
      'Cat5 分鐘前 · 直線 560 公尺',
      'Ben現在 · 直線 3.3 公里',
      'Ann沒有分享位置',
    ]);
  });

  it('moves the map only to someone whose position is known', () => {
    share();
    const onShow = vi.fn();
    wrap(<TeamPage m={m} onShow={onShow} />);
    expect(screen.queryByRole('button', { name: /Ann/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Cat/ }));
    expect(onShow.mock.calls[0][0]).toMatchObject({ id: 'near', lat: 45.575 });
  });

  it('leads to the team page of the app without a team, or alone in one', () => {
    const onOpenTeam = vi.fn();
    wrap(<TeamPage m={m} onShow={vi.fn()} onOpenTeam={onOpenTeam} />);
    fireEvent.click(screen.getByText(m.team.join));
    act(() => bridge.setTeam({ name: 'Les Arcs', members: [] }));
    fireEvent.click(screen.getByText(m.team.invite));
    expect(onOpenTeam).toHaveBeenCalledTimes(2);
  });

  it('counts who can be seen on the button, and says SOS instead when someone calls for help', () => {
    const Button = () => <MapTeamButton m={m} summary={useTeamSummary()} open={false} onClick={() => {}} />;
    wrap(<Button />);
    act(() => share());
    expect(screen.getByRole('button')).toHaveTextContent('SOS');
    act(() => bridge.setTeam({ ...team, members: team.members.slice(0, 3) }));
    expect(screen.getByRole('button')).toHaveTextContent('2');
    expect(screen.getByRole('button')).toHaveAccessibleName('團隊, 2 人正在分享位置');
  });
});
