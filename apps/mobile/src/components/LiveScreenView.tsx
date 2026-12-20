import React, { forwardRef, useImperativeHandle, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { getWebRTC } from '../services/native-features';
import { clampViewport, fit, liveRotation, pinchViewport, previewPoint, type FingerPair, type OrientationMode, type Point } from '../lib/liveGestures';

export type LiveVideo = {
  point: (touch: Point) => Point | null;
  pinch: (start: FingerPair, next: FingerPair) => void;
  reset: () => void;
};

type Props = {
  url: string;
  orientation: OrientationMode;
  aspect?: number;
  onZoom: (zoomed: boolean) => void;
};

export const LiveScreenView = forwardRef<LiveVideo, Props>(function LiveScreenView(
  { url, orientation, aspect = 16 / 9, onZoom }, ref,
) {
  const { RTCView } = getWebRTC();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [videoAspect, setVideoAspect] = useState(aspect);
  const [viewport, setViewport] = useState(fit);
  const rotated = orientation !== 'portrait';
  const frame = { ...size, aspect: rotated ? 1 / videoAspect : videoAspect };
  const { x, y, scale } = clampViewport(viewport, frame);
  const width = (rotated ? size.height : size.width) * scale;
  const height = (rotated ? size.width : size.height) * scale;

  React.useEffect(() => { onZoom(scale > 1); }, [scale, onZoom]);
  useImperativeHandle(ref, () => ({
    point(touch) { return previewPoint(touch, frame, { x, y, scale }, orientation); },
    pinch(start, next) {
      setViewport(previous => pinchViewport(clampViewport(previous, frame), start, next, frame));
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
