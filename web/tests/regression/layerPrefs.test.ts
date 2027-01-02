import { beforeEach, describe, expect, it } from 'vitest';
import { officialStatusPages } from '../../src/data/officialStatus.ts';
import { readLayerChoices, rememberLayerChoice } from '../../src/ui/resort/view/layerPrefs.ts';

describe('remembered map layers', () => {
  beforeEach(() => window.localStorage.clear());

  it('remembers each layer that was switched, and nothing else', () => {
    expect(readLayerChoices()).toEqual({});
    rememberLayerChoice('contours', true);
    rememberLayerChoice('runNames', false);
    rememberLayerChoice('contours', false);
    expect(readLayerChoices()).toEqual({ contours: false, runNames: false });
  });

  it('keeps place names off for people who switched them off in an older version', () => {
    window.localStorage.setItem('skiresort:names-off', '1');
    expect(readLayerChoices()).toEqual({ labels: false });
    rememberLayerChoice('slope', true);
    expect(readLayerChoices()).toEqual({ labels: false, slope: true });
    rememberLayerChoice('labels', true);
    expect(readLayerChoices()).toEqual({ labels: true, slope: true });
  });

  it('ignores damaged or unknown settings', () => {
    window.localStorage.setItem('skiresort:layers', '{"slope":"yes","gone":true,"roads":true}');
    expect(readLayerChoices()).toEqual({ roads: true });
    window.localStorage.setItem('skiresort:layers', '{broken');
    expect(readLayerChoices()).toEqual({});
  });
});

describe('official page on what is open', () => {
  it('points to the side of the valley the run is on', () => {
    const side = (lat: number, lon: number) => officialStatusPages('paradiski', { lat, lon })[0].name;
    expect(side(45.573, 6.801)).toBe('Les Arcs');
    expect(side(45.553, 6.765)).toBe('Les Arcs');
    expect(side(45.56, 6.735)).toBe('La Plagne');
    expect(side(45.495, 6.77)).toBe('La Plagne');
    expect(officialStatusPages('niseko-united')).toEqual([]);
  });
});
