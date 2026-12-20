import type { LivePointer } from '../../../../packages/shared/src/paired-channel';
import type { Point } from './liveGestures';

type Target = (point: Point) => Point | null;
type Send = (command: LivePointer) => void;

// One gesture owns one session, even if the stream changes before finger-up.
export class DirectTouchGesture {
  private hold?: ReturnType<typeof setTimeout>;
  private origin: Point | null = null;
  private moved = false;
  private dragging = false;
  private cancelled = false;
  private scrollTarget?: boolean;
  private lastMove = 0;

  constructor(private session: string, private target: Target, private send: Send) {}

  start(point: Point) {
    if (!this.target(point)) return;
    this.origin = point;
    this.hold = setTimeout(() => {
      if (this.origin && !this.moved) this.dragging = this.at('down', this.origin);
    }, 500);
  }

  move(point: Point) {
    if (!this.origin || this.cancelled) return;
    if (Math.hypot(point.x - this.origin.x, point.y - this.origin.y) >= 6) {
      this.moved = true;
      clearTimeout(this.hold);
    }
    if (!this.moved || Date.now() - this.lastMove < 16) return;
    this.lastMove = Date.now();
    this.at('move', point);
  }

  finish(point?: Point) {
    if (point && this.origin && Math.hypot(point.x - this.origin.x, point.y - this.origin.y) >= 6) {
      this.moved = true;
    }
    if (this.dragging || this.moved) {
      if (point) this.at('move', point);
    } else if (this.origin && point && this.target(point)) {
      this.at('click', this.origin);
    }
    this.cancel();
  }

  addFinger() {
    clearTimeout(this.hold);
    this.origin = null;
    if (this.dragging || this.moved) this.cancel();
  }

  rightClick(center: Point) {
    this.at('right', center);
  }

  focusScroll(center: Point) {
    // Move once, only after deciding this is scrolling rather than a pinch.
    if (this.cancelled) return false;
    return this.scrollTarget ??= this.at('move', center);
  }

  cancel() {
    this.cancelled = true;
    clearTimeout(this.hold);
    if (this.dragging) this.send({ type: 'LIVE_POINTER', session: this.session, action: 'up' });
    this.dragging = false;
  }

  private at(action: Exclude<LivePointer['action'], 'up'>, point: Point) {
    if (this.cancelled) return false;
    const target = this.target(point);
    if (!target) return false;
    this.send({ type: 'LIVE_POINTER', session: this.session, action, x: target.x, y: target.y });
    return true;
  }
}
