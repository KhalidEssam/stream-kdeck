import { Injectable } from '@nestjs/common';
import * as robot from '@jitsi/robotjs';
import { screen } from 'electron';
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

  moveToDisplay(displayId: string): void {
    // Never carry an active drag across monitors or move an already visible pointer.
    if (this.leftHeld) return;
    const display = screen.getAllDisplays().find(d => String(d.id) === displayId);
    if (!display || screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id === display.id) return;

    this.moveWithinDisplay(display, 0.5, 0.5);
  }

  moveToPreviewPoint(displayId: string, x: number, y: number): boolean {
    if (![x, y].every(n => Number.isFinite(n) && n >= 0 && n <= 1)) return false;
    const display = screen.getAllDisplays().find(d => String(d.id) === displayId);
    if (!display) return false;
    this.moveWithinDisplay(display, x, y);
    return true;
  }

  private moveWithinDisplay(display: Electron.Display, u: number, v: number) {
    requireInputAccess();
    const { x, y, width, height } = display.bounds;
    // The right and bottom edges belong to the last pixel of this display.
    const point = {
      x: x + Math.min(width - 1, Math.floor(u * width)),
      y: y + Math.min(height - 1, Math.floor(v * height)),
    };
    // RobotJS uses desktop pixels on Windows/X11 and logical points on macOS.
    const target = process.platform === 'darwin' ? point : screen.dipToScreenPoint(point);
    if (process.platform === 'win32') robot.updateScreenMetrics();
    this.movePointer(target.x, target.y);
  }

  async moveMouse(dx: number, dy: number): Promise<void> {
    const x = clamp(dx);
    const y = clamp(dy);
    if (!x && !y) return;
    requireInputAccess();
    const pos = robot.getMousePos();
    this.movePointer(pos.x + x, pos.y + y);
  }

  private movePointer(x: number, y: number) {
    // macOS distinguishes a drag from ordinary movement while the button is down.
    if (this.leftHeld) robot.dragMouse(x, y);
    else robot.moveMouse(x, y);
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
