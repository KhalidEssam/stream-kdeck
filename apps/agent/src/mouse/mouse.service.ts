import { Injectable } from '@nestjs/common';
import * as robot from '@jitsi/robotjs';
import { requireInputAccess } from '../input/accessibility';

const MAX_DELTA = 200;
function clamp(value: number): number {
  if (!Number.isFinite(value)) throw new Error('Invalid mouse delta');
  return Math.max(-MAX_DELTA, Math.min(MAX_DELTA, Math.round(value)));
}

@Injectable()
export class MouseService {
  private leftHeld = false;

  constructor() {
    // Avoid RobotJS's synchronous sleep on every trackpad motion.
    robot.setMouseDelay(0);
  }

  async moveMouse(dx: number, dy: number): Promise<void> {
    const x = clamp(dx);
    const y = clamp(dy);
    if (!x && !y) return;
    requireInputAccess();
    const pos = robot.getMousePos();
    // macOS distinguishes a drag from ordinary movement while the button is down.
    if (this.leftHeld) robot.dragMouse(pos.x + x, pos.y + y);
    else robot.moveMouse(pos.x + x, pos.y + y);
  }

  async clickMouse(
    button: 'left' | 'right' | 'middle',
    action: 'click' | 'down' | 'up',
  ): Promise<void> {
    if (button !== 'left' && button !== 'right' && button !== 'middle') {
      throw new Error('Unknown mouse button');
    }
    requireInputAccess();
    if (action === 'click') robot.mouseClick(button);
    else if (action === 'down' || action === 'up') robot.mouseToggle(action, button);
    else throw new Error(`Unknown mouse action: "${action as string}"`);
    if (button === 'left') this.leftHeld = action === 'down';
  }

  async scrollMouse(dx: number, dy: number): Promise<void> {
    const x = clamp(dx);
    const y = clamp(dy);
    // The trackpad sends positive Y for down. RobotJS uses positive Y for up.
    if (!x && !y) return;
    requireInputAccess();
    robot.scrollMouse(x, y ? -y : 0);
  }
}
