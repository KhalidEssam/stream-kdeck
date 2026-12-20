import * as robot from '@jitsi/robotjs';
import { screen } from 'electron';
import { MouseService } from '../src/mouse/mouse.service';

jest.mock('electron', () => ({
  screen: {
    getAllDisplays: () => [
      { id: 3, bounds: { x: 0, y: 0, width: 1920, height: 1080 } },
      { id: 9, bounds: { x: -1280, y: -200, width: 1280, height: 720 } },
    ],
    getCursorScreenPoint: () => ({ x: 100, y: 200 }),
    getDisplayNearestPoint: jest.fn(() => ({ id: 3 })),
    dipToScreenPoint: jest.fn(() => ({ x: -960, y: 240 })),
  },
}));

jest.mock('@jitsi/robotjs', () => ({
  setMouseDelay: jest.fn(),
  updateScreenMetrics: jest.fn(),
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

  it('centers on a scaled monitor left of primary and continues relative movement and scrolling', async () => {
    service.moveToDisplay('9');
    const point = process.platform === 'darwin' ? { x: -640, y: 160 } : { x: -960, y: 240 };
    if (process.platform !== 'darwin') {
      expect(screen.dipToScreenPoint).toHaveBeenCalledWith({ x: -640, y: 160 });
    }
    if (process.platform === 'win32') expect(robot.updateScreenMetrics).toHaveBeenCalled();
    expect(robot.moveMouse).toHaveBeenCalledWith(point.x, point.y);
    (robot.getMousePos as jest.Mock).mockReturnValueOnce(point);
    await service.moveMouse(6, -3);
    expect(robot.moveMouse).toHaveBeenLastCalledWith(point.x + 6, point.y - 3);
    await service.scrollMouse(0, 12);
    expect(robot.scrollMouse).toHaveBeenCalledWith(0, -12);
    expect(robot.mouseClick).not.toHaveBeenCalled();
  });

  it('leaves the pointer alone on its current display, a missing display or during a drag', async () => {
    service.moveToDisplay('3');
    service.moveToDisplay('missing');
    await service.clickMouse('left', 'down');
    service.moveToDisplay('9');
    expect(robot.moveMouse).not.toHaveBeenCalled();
    expect(robot.dragMouse).not.toHaveBeenCalled();
    await service.clickMouse('left', 'up');
    service.moveToDisplay('9');
    expect(robot.moveMouse).toHaveBeenCalledTimes(1);
  });

  it('moves relative to the current position without a blocking mouse delay', async () => {
    await service.moveMouse(10, -5);
    expect(robot.setMouseDelay).toHaveBeenCalledWith(0);
    expect(robot.getMousePos).toHaveBeenCalled();
    expect(robot.moveMouse).toHaveBeenCalledWith(110, 195);
  });

  it('maps direct touches and drags to the selected display without crossing its edges', async () => {
    const convert = jest.mocked(screen.dipToScreenPoint);
    convert.mockImplementationOnce(point => point).mockImplementationOnce(point => point);
    expect(service.moveToPreviewPoint('9', 0.25, 0.5)).toBe(true);
    expect(robot.moveMouse).toHaveBeenCalledWith(-960, 160);
    await service.clickMouse('left', 'down');
    expect(service.moveToPreviewPoint('9', 1, 1)).toBe(true);
    expect(robot.dragMouse).toHaveBeenCalledWith(-1, 519);
    await service.clickMouse('left', 'up');
  });

  it('ignores invalid preview coordinates and removed displays', () => {
    for (const n of [NaN, -0.01, 1.01, Infinity]) {
      expect(service.moveToPreviewPoint('3', n, 0.5)).toBe(false);
      expect(service.moveToPreviewPoint('3', 0.5, n)).toBe(false);
    }
    expect(service.moveToPreviewPoint('77', 0, 0)).toBe(false);
    expect(robot.moveMouse).not.toHaveBeenCalled();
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
