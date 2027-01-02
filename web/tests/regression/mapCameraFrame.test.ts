import * as THREE from 'three';
import { expect, it } from 'vitest';
import { CleanMapCamera } from '../../src/scene/cleanMapCamera.ts';

const W = 360;
const H = 740;
const INSETS = { left: 0, top: 60, bottom: 130, still: false };

function frame(points: THREE.Vector3[]) {
  const camera = new THREE.PerspectiveCamera(43, W / H, 1, 60000);
  const dom = document.createElement('canvas');
  Object.defineProperties(dom, { clientWidth: { value: W }, clientHeight: { value: H } });
  const map = new CleanMapCamera(camera, dom);
  map.setPanBounds(12000);
  map.framePoints(points);
  map.update(0.1);
  // The drawer opens while the camera is on its way.
  map.setInsets(INSETS);
  for (let i = 0; i < 20; i++) map.update(0.1);
  camera.updateMatrixWorld();
  return points.map((p) => {
    const at = p.clone().project(camera);
    return { x: (at.x * 0.5 + 0.5) * W, y: (-at.y * 0.5 + 0.5) * H };
  });
}

it('brings days in two far apart valleys onto a narrow screen', () => {
  for (const turn of [0, 0.8, 1.6, 2.4]) {
    const far = (r: number, y: number) => new THREE.Vector3(Math.cos(turn) * r, y, Math.sin(turn) * r);
    for (const { x, y } of frame([far(-4700, 1400), far(-4300, 2600), far(4300, 1250), far(4700, 2400)])) {
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(W);
      expect(y).toBeGreaterThan(INSETS.top);
      expect(y).toBeLessThan(H - INSETS.bottom);
    }
  }
});

it('goes close to a single short run', () => {
  const [a, b] = frame([new THREE.Vector3(3000, 2000, 1000), new THREE.Vector3(3200, 1900, 1100)]);
  expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(80);
});
