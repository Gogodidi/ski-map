import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ensureSkiResortBridge, registerBridgeHandlers } from '../../src/core/androidBridge.ts';
import { getResortShortName } from '../../src/data/resortMetadata.ts';
import { I18nProvider } from '../../src/ui/i18n.tsx';
import { MESSAGES } from '../../src/ui/locales.ts';
import { DrawerHome, LayersPage, MapDrawer } from '../../src/ui/resort/view/MapDrawer.tsx';
import type { SheetSnap } from '../../src/ui/resort/view/resortViewTypes.ts';

const m = MESSAGES.en.resort3d;

beforeAll(() => {
  // jsdom has no layout, so nothing to observe
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});
const wrap = (ui: React.ReactNode) =>
  render(
    <I18nProvider locale="en" messages={MESSAGES.en}>
      {ui}
    </I18nProvider>,
  );

const drawer = (sheet: SheetSnap, extra: Partial<Parameters<typeof MapDrawer>[0]> = {}) => (
  <MapDrawer
    m={m}
    layout="bottom"
    sheet={sheet}
    onSheet={() => {}}
    hidden={false}
    title="Les Arcs & La Plagne"
    tabs={[{ id: 'forecast', label: 'Forecast' }]}
    tab="forecast"
    onTab={() => {}}
    page={null}
    onPageDone={() => {}}
    peek={<p>tiles</p>}
    footerRef={() => {}}
    panelRef={{ current: null }}
    containerHeight={852}
    safeTop={59}
    safeBottom={34}
    sideTop={0}
    onRest={() => {}}
    {...extra}
  >
    <p>full content</p>
  </MapDrawer>
);

describe('map drawer', () => {
  it('still opens when the phone breaks off the drag halfway', () => {
    const onSheet = vi.fn();
    wrap(drawer('summary', { onSheet }));
    const head = screen.getByRole('region').querySelector('.md-head') as HTMLElement;
    head.setPointerCapture = () => {};
    const at = (clientY: number) => ({ pointerId: 1, clientY });
    fireEvent.pointerDown(head, at(700));
    fireEvent.pointerMove(head, at(600));
    fireEvent.pointerMove(head, at(200));
    fireEvent.pointerCancel(head, at(0));
    expect(onSheet).toHaveBeenCalledWith('expand');
  });

  it('opens fully while typing in a page, so the keyboard does not cover the field', () => {
    vi.useFakeTimers();
    const onRest = vi.fn();
    const page = { id: 'stay', title: 'My stay', content: <input type="search" aria-label="Search" /> };
    wrap(drawer('summary', { page: page as never, onRest }));
    const sheet = screen.getByRole('region', { name: 'My stay' });
    const resting = sheet.style.transform;
    const rests = onRest.mock.calls.length;
    expect(resting).not.toBe('translateY(0px)');
    fireEvent.focus(screen.getByLabelText('Search'));
    expect(sheet.style.transform).toBe('translateY(0px)');
    // The map behind must not move for it
    expect(onRest).toHaveBeenCalledTimes(rests);
    fireEvent.blur(screen.getByLabelText('Search'));
    expect(sheet.style.transform).toBe('translateY(0px)');
    act(() => void vi.advanceTimersByTime(400));
    expect(sheet.style.transform).toBe(resting);
    vi.useRealTimers();
  });

  it('leaves the field when the keyboard closes without taking the focus', () => {
    const view = Object.assign(new EventTarget(), { width: 800, height: 380, scale: 1 });
    vi.stubGlobal('visualViewport', view);
    const resize = (to: Partial<typeof view>) => act(() => void Object.assign(view, to).dispatchEvent(new Event('resize')));
    const page = { id: 'stay', title: 'My stay', content: <input type="search" aria-label="Search" /> };
    wrap(drawer('expand', { page: page as never }));
    const field = screen.getByLabelText('Search');
    act(() => field.focus());
    resize({ height: 130 });
    resize({ height: 170 });
    expect(field).toHaveFocus();
    // Turning the phone gives more height too, with the keyboard still open
    resize({ width: 380, height: 460 });
    expect(field).toHaveFocus();
    resize({ height: 800 });
    expect(field).not.toHaveFocus();
    vi.stubGlobal('visualViewport', undefined);
  });

  it('keeps the field above the keyboard on a phone on its side', () => {
    const page = { id: 'stay', title: 'My stay', content: <input type="search" aria-label="Search" /> };
    const side = { layout: 'side', sideTop: 68, safeTop: 0, safeBottom: 21, page: page as never } as const;
    const { unmount } = wrap(drawer('expand', { ...side, containerHeight: 402 }));
    const card = screen.getByRole('region', { name: 'My stay' });
    expect(card.style.top).toBe('68px');
    fireEvent.focus(screen.getByLabelText('Search'));
    expect(card).toHaveClass('is-bare', 'is-lean');
    expect(card.style.top).toBe('4px');
    expect(card.style.height).toBe(`${402 - 4 - 21}px`);
    unmount();
    // A tablet has the room, so its card stays where it is
    wrap(drawer('expand', { ...side, containerHeight: 820 }));
    fireEvent.focus(screen.getByLabelText('Search'));
    expect(screen.getByRole('region', { name: 'My stay' }).style.top).toBe('68px');
  });

  it('shows the tiles half open and the tabs fully open', () => {
    const { rerender } = wrap(drawer('summary'));
    expect(screen.getByText('tiles')).toBeVisible();
    expect(screen.getByText('full content')).not.toBeVisible();
    rerender(
      <I18nProvider locale="en" messages={MESSAGES.en}>
        {drawer('expand')}
      </I18nProvider>,
    );
    expect(screen.getByText('tiles')).not.toBeVisible();
    expect(screen.getByText('full content')).toBeVisible();
  });

  it('keeps the map visible above the fully open drawer', () => {
    const { container } = wrap(drawer('expand'));
    const el = container.querySelector<HTMLElement>('.md-drawer');
    expect(el?.style.height).toBe(`${852 - 59 - 72}px`);
    expect(el?.style.transform).toBe('translateY(0px)');
  });

  it('reports its resting height including the home indicator', () => {
    const onRest = vi.fn();
    wrap(drawer('fold', { onRest }));
    expect(onRest).toHaveBeenLastCalledWith(50 + 34);
  });

  it('moves focus to a page title and back to the button that opened it', () => {
    const page = { id: 'layers' as const, title: 'Layers', content: <p>switches</p> };
    const ui = (open: boolean) => (
      <I18nProvider locale="en" messages={MESSAGES.en}>
        <button type="button">opener</button>
        {drawer('summary', { page: open ? page : null })}
      </I18nProvider>
    );
    const { rerender } = render(ui(false));
    screen.getByText('opener').focus();
    rerender(ui(true));
    expect(screen.getByRole('heading', { name: 'Layers' })).toHaveFocus();
    rerender(ui(false));
    expect(screen.getByText('opener')).toHaveFocus();
  });
});

describe('drawer home', () => {
  const props = {
    m,
    ready: true,
    forecast: {
      elevation: 'mid',
      geo: null,
      forecast: null,
    } as never,
    lastLift: { bases: [], config: { closingMinutes: 960 }, status: { remainingMinutes: 0 } } as never,
    moreActive: false,
    onForecast: () => {},
    onLastLift: () => {},
    onRoute: () => {},
    onMore: () => {},
  };

  it('keeps all three tiles without data', () => {
    const { container } = wrap(<DrawerHome {...props} />);
    expect(container.querySelectorAll('.md-tile')).toHaveLength(3);
    expect(container.textContent).toContain('—');
  });

  it('keeps to five tools, with what is set up once behind More', () => {
    const onMore = vi.fn();
    const { container } = wrap(
      <DrawerHome {...props} ownRoutes={{ label: 'My routes', onClick: () => {} }} onMeet={() => {}} onDining={() => {}} onMore={onMore} />,
    );
    expect(container.querySelectorAll('.md-tool')).toHaveLength(5);
    expect(screen.queryByText(m.dock.skiPlan)).toBeNull();
    expect(screen.queryByText(m.stay.tool)).toBeNull();
    fireEvent.click(screen.getByText(m.dock.more));
    expect(onMore).toHaveBeenCalledOnce();
  });

  it('offers only what the app can open', () => {
    wrap(<DrawerHome {...props} />);
    expect(screen.queryByText(m.meet.tool)).toBeNull();
    expect(screen.queryByText(m.dining.tool)).toBeNull();
  });
});

describe('layers page', () => {
  it('switches a layer without closing and leaves out empty groups', () => {
    const onChange = vi.fn();
    wrap(
      <LayersPage
        m={m}
        groups={[
          {
            title: 'Terrain',
            rows: [{ kind: 'switch', id: 'slope', label: 'Slope', on: false, onChange }],
          },
          { title: 'Nothing here', rows: [] },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole('switch', { name: 'Slope' }));
    expect(onChange).toHaveBeenCalledWith(true);
    expect(screen.queryByText('Nothing here')).toBeNull();
  });
});

describe('app bridge', () => {
  it('tells the app whether Back closed a panel', () => {
    const bridge = ensureSkiResortBridge();
    expect(bridge.handleBack()).toBe(false);
    const release = registerBridgeHandlers({ handleBack: () => true });
    expect(bridge.handleBack()).toBe(true);
    release();
    expect(bridge.handleBack()).toBe(false);
  });

  it('keeps short names within the title row', () => {
    for (const locale of ['zh-TW', 'ja', 'en']) {
      expect(getResortShortName('paradiski', locale)?.length).toBeLessThanOrEqual(22);
    }
    expect(getResortShortName('niseko-united', 'en')).toBeNull();
  });
});
