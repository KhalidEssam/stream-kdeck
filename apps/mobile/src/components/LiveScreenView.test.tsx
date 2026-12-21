import React, { act, createRef } from 'react';
import { createRoot } from 'react-dom/client';
import type { Point } from '../lib/liveGestures';
import { LiveScreenView, type LiveVideo } from './LiveScreenView';

let mockLayout: (event: object) => void;
jest.mock('react-native', () => ({
  StyleSheet: { create: (styles: object) => styles },
  View: ({ onLayout, children }: React.PropsWithChildren<{ onLayout: typeof mockLayout }>) => {
    mockLayout = onLayout;
    return children;
  },
}));
jest.mock('../services/native-features', () => ({ getWebRTC: () => ({ RTCView: () => null }) }));

it('follows at every pinch scale, freezes for direct touch and stops tracking on Fit', async () => {
  const root = createRoot(document.createElement('div'));
  const env = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const previous = env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT = true;
  const video = createRef<LiveVideo>();
  const center = { x: 400, y: 225 };
  const cursor = { x: 0.7, y: 0.4 };
  const stop = jest.fn();
  let move!: (point: Point) => void;
  const subscribe = jest.fn((listener: typeof move) => { move = listener; return stop; });
  const render = (direct: boolean) => root.render(
    <LiveScreenView url="test" ref={video} orientation="portrait" onZoom={jest.fn()}
      subscribeCursor={direct ? undefined : subscribe} />,
  );
  const pinch = (from: number, to: number) =>
    video.current!.pinch({ ...center, distance: from }, { ...center, distance: to });
  try {
    await act(async () => render(false));
    await act(async () => mockLayout({ nativeEvent: { layout: { width: 800, height: 450 } } }));
    expect(subscribe).not.toHaveBeenCalled();
    await act(async () => pinch(100, 200));
    await act(async () => move(cursor));
    expect(video.current!.point(center)).toEqual(cursor);
    await act(async () => pinch(200, 300));
    expect(video.current!.point(center)).toEqual(cursor);
    expect(subscribe).toHaveBeenCalledTimes(1);
    await act(async () => render(true));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(video.current!.point(center)).toEqual(cursor);
    await act(async () => render(false));
    expect(subscribe).toHaveBeenCalledTimes(2);
    await act(async () => video.current!.reset());
    expect(stop).toHaveBeenCalledTimes(2);
    expect(video.current!.point(center)).toEqual({ x: 0.5, y: 0.5 });
  } finally {
    await act(async () => root.unmount());
    env.IS_REACT_ACT_ENVIRONMENT = previous;
  }
});
