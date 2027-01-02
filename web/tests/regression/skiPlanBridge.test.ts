import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSkiPlanOverlay } from '../../src/engine/skiPlanOverlay.ts';

const plan = ['A', 'B', 'C'].map((name, i) => ({ id: name, name, lat: 45.5 + i, lon: 6.8, ele: 2000 }));

function setup() {
  const container = document.createElement('div');
  const canvas = document.createElement('canvas');
  container.append(canvas);
  document.body.append(container);
  const onWaypointsChange = vi.fn();
  const overlay = createSkiPlanOverlay({
    container,
    scene: new THREE.Scene(),
    cam: new THREE.PerspectiveCamera(),
    renderer: { domElement: canvas, getDrawingBufferSize: (v: THREE.Vector2) => v, getPixelRatio: () => 1 } as unknown as THREE.WebGLRenderer,
    surface: () => 2000,
    toWorld: (lat: number, lon: number) => [lat, lon],
    toGeo: (x: number, z: number) => ({ lat: x, lon: z }),
    nearRadius: 1000,
    snap: () => {},
    onWaypointsChange,
  });
  return { overlay, container, canvas, names: () => onWaypointsChange.mock.lastCall?.[0].map((w: { name: string }) => w.name) };
}

afterEach(() => document.body.replaceChildren());

describe('ski plan shared with the app', () => {
  it('reports edits and keeps undo after the app echoes them back', () => {
    const { overlay, names } = setup();
    overlay.setPlanWaypoints(plan);
    overlay.reverse();
    expect(names()).toEqual(['C', 'B', 'A']);
    overlay.setPlanWaypoints([...plan].reverse());
    overlay.undo();
    expect(names()).toEqual(['A', 'B', 'C']);
  });

  it('tapping points does not select runs or zoom the map', () => {
    const { overlay, canvas } = setup();
    const zoom = vi.fn();
    canvas.addEventListener('dblclick', zoom);
    expect(overlay.isPlacingPoints()).toBe(false);
    overlay.setInteractionMode('tap');
    expect(overlay.isPlacingPoints()).toBe(true);
    canvas.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(zoom).not.toHaveBeenCalled();
    overlay.setInteractionMode('browse');
    canvas.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(zoom).toHaveBeenCalledOnce();
    expect(readFileSync('src/scene/cleanEngine.ts', 'utf8')).toContain('skiPlanOverlay?.isPlacingPoints()) return;');
  });

  it('the map page passes edits on to the app', () => {
    const engine = readFileSync('src/scene/cleanEngine.ts', 'utf8');
    expect(engine).toContain('onWaypointsChange: notifyNativeSkiPlanChanged');
  });
});
