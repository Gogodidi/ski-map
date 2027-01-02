import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapLegendProps } from '../../src/ui/resort/view/MapControls.tsx';
import { MapLegend } from '../../src/ui/resort/view/MapControls.tsx';
import { readLegendOff, rememberLegendOff } from '../../src/ui/resort/view/legendPrefs.ts';
import { MESSAGES } from '../../src/ui/locales.ts';

beforeEach(() => window.localStorage.clear());

const props = (off: string[], onToggle = vi.fn()) =>
  ({
    m: MESSAGES.en.resort3d,
    levels: [
      { key: '1.5', shape: 'circle', label: 'Blue' },
      { key: '3', shape: 'diamond', label: 'Black' },
    ],
    layers: {},
    analysis: { state: { freezeEnabled: false } },
    heatmap: { enabled: false, resortActivities: [] },
    off,
    onToggle,
    offNote: 'Left out of planning',
  }) as unknown as MapLegendProps;

describe('legend', () => {
  it('switches a colour off and on again', () => {
    const onToggle = vi.fn();
    const { container, rerender } = render(<MapLegend {...props([], onToggle)} />);
    fireEvent.click(container.querySelector('button')!);
    const black = () => screen.getByText('Black').closest('[aria-pressed], [role="switch"]')!;
    const state = () => black().getAttribute('aria-pressed') ?? black().getAttribute('aria-checked');
    expect(state()).toBe('true');
    expect(screen.getByText('Left out of planning')).not.toBeVisible();
    fireEvent.click(black());
    expect(onToggle).toHaveBeenCalledWith('3');
    rerender(<MapLegend {...props(['3'], onToggle)} />);
    expect(state()).toBe('false');
    expect(screen.getByText('Left out of planning')).toBeVisible();
  });

  it('remembers the choice and ignores kinds it does not know', () => {
    rememberLegendOff(['3', 'lift', 'purple']);
    expect(readLegendOff()).toEqual(['3', 'lift']);
    window.localStorage.setItem('skiresort:legend-off', '{');
    expect(readLegendOff()).toEqual([]);
  });
});
