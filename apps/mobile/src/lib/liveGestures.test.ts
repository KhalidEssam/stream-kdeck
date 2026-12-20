import { classifyPair, fit, liveRotation, orientDelta, pinchViewport, samplePair } from './liveGestures';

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

it('maps movement and scroll along the displayed axes', () => {
  expect(orientDelta('portrait', 2, 3)).toEqual({ x: 2, y: 3 });
  expect(orientDelta('landscape', 2, 3)).toEqual({ x: 3, y: -2 });
  expect(orientDelta('landscape-flip', 2, 3)).toEqual({ x: -3, y: 2 });
});
