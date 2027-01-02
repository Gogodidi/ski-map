import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ensureSkiResortBridge, registerBridgeHandlers } from '../../src/core/androidBridge.ts';
import { meetPlaces, nearestMeetPlace, readMeetupFlags, subscribeMeetupFlags } from '../../src/planner/meetups.ts';
import { I18nProvider } from '../../src/ui/i18n.tsx';
import { MESSAGES } from '../../src/ui/locales.ts';
import { MeetPlacePage } from '../../src/ui/resort/view/MeetPlacePage.tsx';
import type { CatalogEntry, ResortPoi } from '../../src/ui/resort/view/resortViewTypes.ts';

const entry = (kind: 'lift' | 'piste', name: string) =>
  ({ id: name, kind, name, start: { lat: 45.57, lon: 6.8 }, end: { lat: 45.58, lon: 6.82 } }) as unknown as CatalogEntry;
const hotel = { id: 'h', kind: 'lodging', type: 'hotel', lat: 45.571, lon: 6.8, name: { en: 'Hotel Aiguille' } } as ResortPoi;
const places = meetPlaces([entry('lift', 'Transarc'), entry('lift', ''), entry('piste', 'Arpette')], [hotel, { ...hotel, id: 'x', name: {} }], (p) => p.name?.en ?? null);

describe('meeting points', () => {
  it('offers both stations of named lifts, and named buildings', () => {
    expect(places.map((p) => p.id)).toEqual(['Transarc:bottom', 'Transarc:top', 'h']);
  });

  it('names a tapped spot after what is right next to it', () => {
    expect(nearestMeetPlace({ lat: 45.5802, lon: 6.82 }, places)?.id).toBe('Transarc:top');
    // 30 m from the hotel and 80 m from the station: both are within reach, the hotel is meant
    expect(nearestMeetPlace({ lat: 45.57085, lon: 6.8 }, places)?.id).toBe('h');
    expect(nearestMeetPlace({ lat: 45.575, lon: 6.81 }, places)).toBeNull();
  });

  it('finds a place by lift and station and hands it over with its name', () => {
    const onPick = vi.fn();
    render(
      <I18nProvider locale="zh-TW" messages={MESSAGES['zh-TW']}>
        <MeetPlacePage m={MESSAGES['zh-TW'].resort3d} locale="zh-TW" places={places} onPick={onPick} onPickOnMap={vi.fn()} />
      </I18nProvider>,
    );
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'transarc 上站' } });
    fireEvent.click(screen.getByText(/上站$/));
    expect(onPick.mock.calls).toEqual([[places[1], 'Transarc 上站']]);
  });

  it('takes flags from the app and drops broken ones', () => {
    const heard = vi.fn();
    const stop = subscribeMeetupFlags(heard);
    ensureSkiResortBridge().setMeetups([{ id: 'a', lat: 1, lon: 2, label: '10:30' }, { id: 'b', lat: 'x' } as never]);
    expect(readMeetupFlags()).toEqual([{ id: 'a', lat: 1, lon: 2, label: '10:30' }]);
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
  });

  it('waits for the map when the app asks too early', () => {
    const bridge = ensureSkiResortBridge();
    bridge.showPlace({ lat: 1, lon: 2 });
    const showPlace = vi.fn();
    const stopOther = registerBridgeHandlers({ openDayRoute: vi.fn() });
    expect(showPlace).not.toHaveBeenCalled();
    const stop = registerBridgeHandlers({ showPlace });
    expect(showPlace.mock.calls).toEqual([[{ lat: 1, lon: 2 }]]);
    stop();
    stopOther();
  });
});
