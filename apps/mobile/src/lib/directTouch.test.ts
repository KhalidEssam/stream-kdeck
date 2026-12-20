import { DirectTouchGesture } from './directTouch';
import { fit, previewPoint } from './liveGestures';

const frame = { width: 400, height: 800, aspect: 2 };
const center = { x: 200, y: 400 };
const corner = { x: 0, y: 300 };
const margin = { x: 1, y: 299 };
const map = (point: typeof center) => previewPoint(point, frame, fit, 'portrait');

it('maps only the visible picture, excluding the bars above and below it', () => {
  expect(map(margin)).toBeNull();
  expect(map(corner)).toEqual({ x: 0, y: 0 });
  expect(map(center)).toEqual({ x: 0.5, y: 0.5 });
  expect(map({ x: 400, y: 500 })).toEqual({ x: 1, y: 1 });
  expect(map({ x: 400, y: 501 })).toBeNull();
  expect(map({ x: NaN, y: 399 })).toBeNull();
  expect(previewPoint(center, { ...frame, width: 0 }, fit, 'portrait')).toBeNull();
});

it('undoes both rotation directions, zoom, pan and pillarboxing on a portrait monitor', () => {
  const rotated = { ...frame, aspect: 0.5 };
  expect(previewPoint({ x: 0, y: 0 }, rotated, fit, 'landscape')).toEqual({ x: 0, y: 1 });
  expect(previewPoint({ x: 0, y: 0 }, rotated, fit, 'landscape-flip')).toEqual({ x: 1, y: 0 });
  expect(previewPoint(center, rotated, { x: 200, y: -400, scale: 2 }, 'landscape'))
    .toEqual({ x: 0.75, y: 0.75 });
  const wide = { width: 800, height: 400, aspect: 0.5 };
  expect(previewPoint({ x: 299, y: 200 }, wide, fit, 'portrait')).toBeNull();
  expect(previewPoint({ x: 350, y: 200 }, wide, fit, 'portrait')).toEqual({ x: 0.25, y: 0.5 });
});

describe('Direct Touch', () => {
  const send = jest.fn();
  let gesture: DirectTouchGesture;
  beforeEach(() => {
    jest.useFakeTimers();
    send.mockClear();
    gesture = new DirectTouchGesture('screen-2', map, send);
  });
  afterEach(() => { jest.useRealTimers(); });

  it('clicks the point on release and ignores taps in the margins', () => {
    gesture.start(center);
    expect(send).not.toHaveBeenCalled();
    gesture.finish(center);
    expect(send).toHaveBeenCalledWith({ type: 'LIVE_POINTER', session: 'screen-2', action: 'click', x: 0.5, y: 0.5 });
    const miss = new DirectTouchGesture('screen-2', map, send);
    miss.start(margin);
    miss.finish(margin);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('moves without clicking when swiping', () => {
    gesture.start(center);
    gesture.move(corner);
    jest.advanceTimersByTime(600);
    gesture.finish(corner);
    expect(send).toHaveBeenCalled();
    expect(send.mock.calls.every(([msg]) => msg.action === 'move')).toBe(true);
  });

  it('starts a drag on hold, then releases once even when cancelled', () => {
    gesture.start(center);
    jest.advanceTimersByTime(501);
    gesture.move(corner);
    gesture.cancel();
    gesture.finish(center);
    expect(send.mock.calls.map(([msg]) => msg.action)).toEqual(['down', 'move', 'up']);
  });

  it('does not click or begin a drag during a pinch', () => {
    gesture.start(center);
    gesture.addFinger();
    jest.advanceTimersByTime(800);
    gesture.finish();
    expect(send).not.toHaveBeenCalled();
  });

  it('targets the two-finger midpoint once when scrolling', () => {
    gesture.addFinger();
    expect(gesture.focusScroll(center)).toBe(true);
    expect(gesture.focusScroll(corner)).toBe(true);
    gesture.finish();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ action: 'move', x: 0.5, y: 0.5 }));
  });

  it('right-clicks the two-finger midpoint', () => {
    gesture.start(corner);
    gesture.addFinger();
    gesture.rightClick(center);
    gesture.finish();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ action: 'right', x: 0.5, y: 0.5 }));
  });
});
