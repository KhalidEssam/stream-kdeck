import { classifyPair, cursorViewport, previewPoint, fit, liveRotation, orientDelta, pinchViewport, samplePair } from './liveGestures';

const frame = { width: 800, height: 450, aspect: 16 / 9 };
const start = { x: 300, y: 180, distance: 100 };

it('clears either sideways rotation with an array when the OS rotates the screen', () => {
  expect(liveRotation('landscape')).toEqual([{ rotate: '90deg' }]);
  expect(liveRotation('landscape-flip')).toEqual([{ rotate: '-90deg' }]);
  expect(liveRotation('portrait')).toEqual([]);
});

it('distinguishes tap jitter, two-finger scroll and pinching in either direction', () => {
  expect(samplePair({ locationX: 250, locationY: 180 }, { locationX: 350, locationY: 180 })).toEqual(start);
  expect(classifyPair(start, { ...start, x: 302, distance: 104 }, true)).toBe('pending');
  expect(classifyPair(start, { ...start, y: 192, distance: 105 }, true)).toBe('scroll');
  expect(classifyPair(start, { ...start, x: 310, distance: 120 }, true)).toBe('pinch');
  expect(classifyPair(start, { ...start, distance: 80 }, true)).toBe('pinch');
  expect(classifyPair(start, { ...start, x: 310, distance: 120 }, false)).toBe('scroll');
});

it('anchors zoom to the moving fingers and returns to fit', () => {
  const next = { x: 320, y: 200, distance: 200 };
  const zoom = pinchViewport(fit, start, next, frame);
  expect(zoom).toEqual({ scale: 2, x: 120, y: 65 });
  expect(pinchViewport(zoom, next, start, frame)).toEqual(fit);
  expect(pinchViewport(fit, next, start, frame)).toEqual(fit);
});

it('bounds zoom and keeps letterboxed video centered along the shorter axis', () => {
  const edge = { x: 10000, y: 10000, distance: 800 };
  expect(pinchViewport(fit, start, edge, frame)).toEqual({ scale: 4, x: 1200, y: 675 });
  expect(pinchViewport(fit, start, { ...edge, distance: 200 }, { ...frame, aspect: 9 / 16 }))
    .toEqual({ scale: 2, x: 0, y: 225 });
  expect(pinchViewport(fit, start, { ...edge, distance: 200 }, { ...frame, width: 450, height: 800 }))
    .toEqual({ scale: 2, x: 225, y: 0 });
});

it.each(['portrait', 'landscape', 'landscape-flip'] as const)('centers the cursor at different zoom levels in %s', mode => {
  const screen = mode === 'portrait' ? frame : { width: 450, height: 800, aspect: 9 / 16 };
  const center = { x: screen.width / 2, y: screen.height / 2 };
  for (const scale of [2, 3.25, 4]) {
    for (const cursor of [{ x: 0.35, y: 0.7 }, { x: 0.73, y: 0.45 }]) {
      const view = cursorViewport(cursor, scale, screen, mode);
      const hit = previewPoint(center, screen, view, mode);
      expect(hit?.x).toBeCloseTo(cursor.x);
      expect(hit?.y).toBeCloseTo(cursor.y);
    }
  }
});

it('stops at edges, respects letterboxing and never pans a fitted preview', () => {
  const cursor = { x: 1, y: 0 };
  expect(cursorViewport(cursor, 2, frame, 'portrait')).toEqual({ x: -400, y: 225, scale: 2 });
  expect(cursorViewport(cursor, 2, { ...frame, width: 450, height: 800 }, 'portrait'))
    .toEqual({ x: -225, y: 0, scale: 2 });
  expect(cursorViewport(cursor, 1, frame, 'portrait')).toBe(fit);
});

it('maps movement and scroll along the displayed axes', () => {
  expect(orientDelta('portrait', 2, 3)).toEqual({ x: 2, y: 3 });
  expect(orientDelta('landscape', 2, 3)).toEqual({ x: 3, y: -2 });
  expect(orientDelta('landscape-flip', 2, 3)).toEqual({ x: -3, y: 2 });
});
