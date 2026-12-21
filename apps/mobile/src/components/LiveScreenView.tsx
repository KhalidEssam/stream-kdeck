import React, { forwardRef, useImperativeHandle, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { getWebRTC } from '../services/native-features';
import type { LiveScreens } from '../services/live-session';
import { clampViewport, cursorViewport, fit, liveRotation, pinchViewport, previewPoint, type FingerPair, type OrientationMode, type Point } from '../lib/liveGestures';

export type LiveVideo = {
  point: (touch: Point) => Point | null;
  pinch: (start: FingerPair, next: FingerPair) => void;
  reset: () => void;
};

type ViewportWithCursor = typeof fit & { cursor?: Point };

type Props = {
  url: string;
  orientation: OrientationMode;
  aspect?: number;
  subscribeCursor?: LiveScreens['subscribeCursor'];
  onZoom: (zoomed: boolean) => void;
};

export const LiveScreenView = forwardRef<LiveVideo, Props>(function LiveScreenView(
  { url, orientation, aspect = 16 / 9, onZoom, subscribeCursor }, ref,
) {
  const { RTCView } = getWebRTC();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [videoAspect, setVideoAspect] = useState(aspect);
  const [viewport, setViewport] = useState<ViewportWithCursor>(fit);
  const zoomed = viewport.scale > 1;
  React.useLayoutEffect(() => {
    if (!zoomed || !subscribeCursor) return;
    return subscribeCursor(cursor => {
      setViewport(previous => previous.scale > 1 ? { ...previous, cursor } : previous);
    });
  }, [zoomed, subscribeCursor]);
  const rotated = orientation !== 'portrait';
  const frame = { ...size, aspect: rotated ? 1 / videoAspect : videoAspect };
  const project = (view: ViewportWithCursor) => view.cursor
    ? cursorViewport(view.cursor, view.scale, frame, orientation)
    : clampViewport(view, frame);
  const { x, y, scale } = project(viewport);
  const width = (rotated ? size.height : size.width) * scale;
  const height = (rotated ? size.width : size.height) * scale;

  React.useEffect(() => { onZoom(zoomed); }, [zoomed, onZoom]);
  useImperativeHandle(ref, () => ({
    point(touch) { return previewPoint(touch, frame, { x, y, scale }, orientation); },
    pinch(start, next) {
      setViewport(previous => {
        const view = pinchViewport(project(previous), start, next, frame);
        // Direct touch resumes manual panning from the last visible position.
        return subscribeCursor && previous.cursor && view.scale > 1 ? { ...view, cursor: previous.cursor } : view;
      });
    },
    reset() { setViewport(fit); },
  }));

  return (
    <View pointerEvents="none" style={styles.layer}
      onLayout={({ nativeEvent: { layout } }) => setSize({ width: layout.width, height: layout.height })}>
      {size.width > 0 && size.height > 0 && (
        <RTCView streamURL={url} objectFit="contain" mirror={false}
          onDimensionsChange={({ nativeEvent }) => {
            if (nativeEvent.width > 0 && nativeEvent.height > 0) setVideoAspect(nativeEvent.width / nativeEvent.height);
          }}
          style={{
            position: 'absolute', width, height,
            left: (size.width - width) / 2 + x, top: (size.height - height) / 2 + y,
            transform: liveRotation(orientation),
          }}
        />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
});
