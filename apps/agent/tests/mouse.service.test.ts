import * as robot from '@jitsi/robotjs';
import { MouseService } from '../src/mouse/mouse.service';

jest.mock('@jitsi/robotjs', () => ({
  setMouseDelay: jest.fn(),
  getMousePos: jest.fn(() => ({ x: 100, y: 200 })),
  moveMouse: jest.fn(),
  dragMouse: jest.fn(),
  mouseClick: jest.fn(),
  mouseToggle: jest.fn(),
  scrollMouse: jest.fn(),
}));

describe('MouseService', () => {
  let service: MouseService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new MouseService();
  });

  it('moves relative to the current position without a blocking mouse delay', async () => {
    await service.moveMouse(10, -5);
    expect(robot.setMouseDelay).toHaveBeenCalledWith(0);
    expect(robot.getMousePos).toHaveBeenCalled();
    expect(robot.moveMouse).toHaveBeenCalledWith(110, 195);
  });

  it('drags during a left hold and resumes ordinary movement on release', async () => {
    await service.clickMouse('left', 'down');
    await service.moveMouse(3, -2);
    expect(robot.dragMouse).toHaveBeenCalledWith(103, 198);
    expect(robot.moveMouse).not.toHaveBeenCalled();
    await service.clickMouse('left', 'up');
    await service.moveMouse(6, 4);
    expect(robot.moveMouse).toHaveBeenCalledWith(106, 204);
  });

  it('clamps motion and supports negative display coordinates', async () => {
    await service.moveMouse(-800, 300);
    expect(robot.moveMouse).toHaveBeenCalledWith(-100, 400);
  });

  it('ignores zero deltas after rounding', async () => {
    await service.moveMouse(0, 0);
    await service.scrollMouse(0.2, -0.1);
    expect(robot.getMousePos).not.toHaveBeenCalled();
    expect(robot.moveMouse).not.toHaveBeenCalled();
    expect(robot.scrollMouse).not.toHaveBeenCalled();
  });

  it.each(['left', 'middle', 'right'] as const)('clicks and holds the %s button', async button => {
    await service.clickMouse(button, 'click');
    expect(robot.mouseClick).toHaveBeenCalledWith(button);
    await service.clickMouse(button, 'down');
    await service.clickMouse(button, 'up');
    expect(robot.mouseToggle).toHaveBeenNthCalledWith(1, 'down', button);
    expect(robot.mouseToggle).toHaveBeenNthCalledWith(2, 'up', button);
  });

  it.each([
    [0, -3, 0, 3],
    [0, 4, 0, -4],
    [-2, 0, -2, 0],
    [5, 0, 5, 0],
    [3, -2, 3, 2],
    [-300, 500, -200, -200],
  ])('scrolls by (%i, %i) with the trackpad axis conventions', async (dx, dy, x, y) => {
    await service.scrollMouse(dx, dy);
    expect(robot.scrollMouse).toHaveBeenCalledWith(x, y);
  });

  it('keeps invalid input away from native calls', async () => {
    await expect(service.moveMouse(NaN, 0)).rejects.toThrow();
    await expect(service.scrollMouse(0, Infinity)).rejects.toThrow();
    await expect(service.clickMouse('invalid' as 'left', 'down')).rejects.toThrow();
    expect(robot.moveMouse).not.toHaveBeenCalled();
    expect(robot.scrollMouse).not.toHaveBeenCalled();
    expect(robot.mouseToggle).not.toHaveBeenCalled();
  });
});
