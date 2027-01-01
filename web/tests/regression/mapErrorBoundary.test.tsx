import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MapErrorBoundary } from '../../src/ui/resort/view/MapErrorBoundary.tsx';
import { useEffect, useState } from 'react';

afterEach(() => {
  delete window.AndroidHost;
  vi.restoreAllMocks();
});

it('hands Back and SOS to the app and offers a reload when the map page crashes', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const onChromeReady = vi.fn();
  window.AndroidHost = { onChromeReady };
  let crash = () => {};
  function Page() {
    const [bad, setBad] = useState(false);
    crash = () => setBad(true);
    useEffect(() => window.AndroidHost?.onChromeReady?.(true), []);
    if (bad) throw new Error('boom');
    return <p>map</p>;
  }
  render(
    <MapErrorBoundary locale="en">
      <Page />
    </MapErrorBoundary>,
  );
  expect(onChromeReady).toHaveBeenLastCalledWith(true);
  act(() => crash());
  expect(onChromeReady).toHaveBeenLastCalledWith(false);
  expect(screen.getByRole('button', { name: 'Reload' })).toBeVisible();
});
