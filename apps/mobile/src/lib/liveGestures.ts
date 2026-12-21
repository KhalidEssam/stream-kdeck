export type OrientationMode = 'portrait' | 'landscape' | 'landscape-flip';
export type Point = { x: number; y: number };
type Touch = { locationX: number; locationY: number };
export type FingerPair = Point & { distance: number };
export type Viewport = Point & { scale: number };
export const fit: Viewport = { x: 0, y: 0, scale: 1 };

export function liveRotation(mode: OrientationMode): { rotate: string }[] {
  // Fabric converts an explicit undefined to null when clearing a rotation.
  // Its development transform validator always expects an array.
  if (mode === 'portrait') return [];
  return [{ rotate: mode === 'landscape' ? '90deg' : '-90deg' }];
}

export function samplePair(a: Touch, b: Touch): FingerPair {
  return {
    x: (a.locationX + b.locationX) / 2,
    y: (a.locationY + b.locationY) / 2,
    distance: Math.hypot(a.locationX - b.locationX, a.locationY - b.locationY),
  };
}

// Lock the gesture once its intent is clear. A pinch can then move its focus
// without sending wheel events, even when finger separation temporarily holds.
export function classifyPair(start: FingerPair, next: FingerPair, live: boolean) {
  const spread = Math.abs(next.distance - start.distance);
  const travel = Math.hypot(next.x - start.x, next.y - start.y);
  if (live && spread >= 8 && spread > travel) return 'pinch';
  if (travel >= (live ? 7 : 2) && (!live || travel >= spread)) return 'scroll';
  return 'pending';
}

export function orientDelta(mode: OrientationMode, x: number, y: number): Point {
  if (mode === 'landscape') return { x: y, y: -x };
  if (mode === 'landscape-flip') return { x: -y, y: x };
  return { x, y };
}

type Frame = { width: number; height: number; aspect: number };

// Invert previewPoint for a cursor expressed in the desktop's unrotated coordinates.
export function cursorViewport(cursor: Point, scale: number, frame: Frame, mode: OrientationMode): Viewport {
  const { width, height, aspect } = frame;
  const inverse = mode === 'portrait' ? mode : mode === 'landscape' ? 'landscape-flip' : 'landscape';
  const offset = orientDelta(inverse, 0.5 - cursor.x, 0.5 - cursor.y);
  return clampViewport({
    scale,
    x: offset.x * Math.min(width, height * aspect) * scale,
    y: offset.y * Math.min(height, width / aspect) * scale,
  }, frame);
}

// Frame.aspect is the displayed (already rotated) aspect ratio, matching RTCView.
export function previewPoint(touch: Point, frame: Frame, view: Viewport, mode: OrientationMode): Point | null {
  const { width, height, aspect } = frame;
  if (width <= 0 || height <= 0 || aspect <= 0 ||
      touch.x < 0 || touch.y < 0 || touch.x > width || touch.y > height) return null;
  const imageWidth = Math.min(width, height * aspect) * view.scale;
  const imageHeight = Math.min(height, width / aspect) * view.scale;
  const delta = orientDelta(mode,
    (touch.x - width / 2 - view.x) / imageWidth,
    (touch.y - height / 2 - view.y) / imageHeight,
  );
  // Ignore letterboxing. Clamping a miss could click the taskbar or a window control.
  if (!(Math.abs(delta.x) <= 0.5 && Math.abs(delta.y) <= 0.5)) return null;
  return { x: delta.x + 0.5, y: delta.y + 0.5 };
}

export function clampViewport(view: Viewport, { width, height, aspect }: Frame): Viewport {
  if (view.scale <= 1) return fit;
  const limit = (offset: number, available: number, image: number) => {
    const bound = Math.max(0, (image * view.scale - available) / 2);
    return Math.min(bound, Math.max(-bound, offset));
  };
  return {
    scale: view.scale,
    x: limit(view.x, width, Math.min(width, height * aspect)),
    y: limit(view.y, height, Math.min(height, width / aspect)),
  };
}

export function pinchViewport(view: Viewport, start: FingerPair, next: FingerPair, frame: Frame): Viewport {
  const scale = Math.min(4, Math.max(1, view.scale * next.distance / Math.max(start.distance, 1)));
  const ratio = scale / view.scale;
  return clampViewport({
    scale,
    x: next.x - frame.width / 2 - (start.x - frame.width / 2 - view.x) * ratio,
    y: next.y - frame.height / 2 - (start.y - frame.height / 2 - view.y) * ratio,
  }, frame);
}
