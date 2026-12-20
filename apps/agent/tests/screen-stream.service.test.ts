import { EventEmitter } from 'node:events';
import { desktopCapturer, screen } from 'electron';
import { MouseService } from '../src/mouse/mouse.service';
import { ScreenStreamService } from '../src/streaming/screen-stream.service';
import { PairingService } from '../src/websocket/pairing.service';

const mockIpc = new EventEmitter();
jest.mock('../src/mouse/mouse.service');
const mouse = new MouseService();
const mockWindow = Object.assign(new EventEmitter(), {
  webContents: Object.assign(new EventEmitter(), {
    session: { setDisplayMediaRequestHandler: jest.fn() },
    mainFrame: {}, ipc: mockIpc, setWindowOpenHandler: jest.fn(),
    executeJavaScript: jest.fn(), send: jest.fn(),
  }),
  loadFile: jest.fn(), destroy: jest.fn(), isDestroyed: () => false,
});
jest.mock('electron', () => ({
  BrowserWindow: jest.fn(() => mockWindow),
  screen: { getPrimaryDisplay: () => ({ id: 3 }), getAllDisplays: jest.fn(() => [
    { id: 9, label: 'Side', size: { width: 900, height: 1600 }, scaleFactor: 1.2 },
    { id: 3, label: 'Desk', size: { width: 1920, height: 1080 }, scaleFactor: 1 },
  ]) },
  desktopCapturer: { getSources: jest.fn() },
}));

const session = 'ab'.repeat(16);
const owner = { readyState: 1, send: jest.fn() };
const other = { readyState: 1, send: jest.fn() };
const start = { type: 'LIVE_START' as const, session };
let service: ScreenStreamService;
beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockIpc.removeAllListeners();
  jest.mocked(mouse.clickMouse).mockResolvedValue(undefined);
  jest.mocked(mouse.moveToPreviewPoint).mockReturnValue(true);
  service = new ScreenStreamService(new PairingService(), mouse);
});
afterEach(() => {
  service.onModuleDestroy();
  jest.useRealTimers();
});

it('selects the primary display by ID and scopes the answer, stop and heartbeat to its owner', async () => {
  const primary = { display_id: '3' };
  (desktopCapturer.getSources as jest.Mock).mockResolvedValue([{ display_id: '9' }, primary]);
  service.handle(owner, start);
  await jest.advanceTimersByTimeAsync(0);
  const handler = mockWindow.webContents.session.setDisplayMediaRequestHandler.mock.calls[0][0];
  const respond = jest.fn();
  handler({ frame: mockWindow.webContents.mainFrame, videoRequested: true }, respond);
  expect(respond).toHaveBeenCalledWith({ video: primary });
  handler({ frame: {}, videoRequested: true }, respond);
  expect(respond).toHaveBeenLastCalledWith({});
  mockIpc.emit('live:offer', {}, 'offer');
  const answer = { type: 'LIVE_ANSWER' as const, session, sdp: 'v=0' };
  service.handle(other, answer);
  service.handle(other, { type: 'LIVE_STOP', session });
  service.handle(owner, { ...answer, session: 'cd'.repeat(16) });
  expect(mockWindow.webContents.send).not.toHaveBeenCalled();
  service.handle(owner, answer);
  expect(mockWindow.webContents.send).toHaveBeenCalledWith('live:answer', 'v=0');
  mockIpc.emit('live:status', {}, 'connected');
  expect(mouse.moveToDisplay).not.toHaveBeenCalled();
  jest.advanceTimersByTime(9000);
  service.handle(other, { type: 'LIVE_KEEPALIVE', session });
  jest.advanceTimersByTime(3001);
  expect(service.active).toBe(false);
  expect(mockWindow.destroy).toHaveBeenCalledTimes(1);
});

it.each(['9', '3'])('moves to explicitly selected display %s once, only after connection', async displayId => {
  (desktopCapturer.getSources as jest.Mock).mockResolvedValue([{ display_id: '3' }, { display_id: '9' }]);
  service.handle(owner, { ...start, displayId });
  await jest.advanceTimersByTimeAsync(0);
  mockIpc.emit('live:offer', {}, 'offer');
  service.handle(owner, { type: 'LIVE_ANSWER', session, sdp: 'v=0' });
  expect(mouse.moveToDisplay).not.toHaveBeenCalled();
  mockIpc.emit('live:status', {}, 'connected');
  mockIpc.emit('live:status', {}, 'connected');
  expect(mouse.moveToDisplay).toHaveBeenCalledTimes(1);
  expect(mouse.moveToDisplay).toHaveBeenCalledWith(displayId);
});

it('ignores a stale connection after the user cancels a monitor switch', async () => {
  (desktopCapturer.getSources as jest.Mock).mockResolvedValue([{ display_id: '9' }]);
  service.handle(owner, { ...start, displayId: '9' });
  await jest.advanceTimersByTimeAsync(0);
  mockIpc.emit('live:offer', {}, 'offer');
  service.handle(owner, { type: 'LIVE_ANSWER', session, sdp: 'v=0' });
  service.handle(owner, { type: 'LIVE_STOP', session });
  mockIpc.emit('live:status', {}, 'connected');
  expect(mouse.moveToDisplay).not.toHaveBeenCalled();
});

it('offers mapped screens primary first, switches by ID and rejects a disconnected target', async () => {
  const secondary = { display_id: '9' };
  (desktopCapturer.getSources as jest.Mock).mockResolvedValue([{ display_id: '3' }, secondary]);
  service.handle(owner, { ...start, displayId: '9' });
  await jest.advanceTimersByTimeAsync(0);
  const handler = mockWindow.webContents.session.setDisplayMediaRequestHandler.mock.calls[0][0];
  const respond = jest.fn();
  const request = { frame: mockWindow.webContents.mainFrame, videoRequested: true };
  handler(request, respond);
  expect(respond).toHaveBeenCalledWith({ video: secondary });
  mockIpc.emit('live:offer', {}, 'offer');
  expect(JSON.parse(owner.send.mock.calls[0][0])).toMatchObject({
    displayId: '9', displays: [
      { id: '3', primary: true, label: 'Desk' },
      { id: '9', primary: false, width: 1080, height: 1920 },
    ],
  });
  (screen.getAllDisplays as jest.Mock).mockReturnValueOnce([{ id: 3 }]);
  handler(request, respond);
  expect(respond).toHaveBeenLastCalledWith({});
});

it('never falls back to primary for an invalid or unavailable monitor', async () => {
  service.handle(owner, { ...start, displayId: 'unknown' });
  expect(desktopCapturer.getSources).not.toHaveBeenCalled();
  expect(JSON.parse(owner.send.mock.calls[0][0]).type).toBe('LIVE_ENDED');
  (desktopCapturer.getSources as jest.Mock).mockResolvedValue([{ display_id: '3' }]);
  service.handle(owner, { ...start, displayId: '9' });
  await jest.advanceTimersByTimeAsync(0);
  expect(service.active).toBe(false);
  expect(mockWindow.loadFile).not.toHaveBeenCalled();
});

it('binds direct touch to the connected owner and selected display, releasing held input on lock', async () => {
  (desktopCapturer.getSources as jest.Mock).mockResolvedValue([{ display_id: '9' }]);
  service.handle(owner, { ...start, displayId: '9' });
  await jest.advanceTimersByTimeAsync(0);
  mockIpc.emit('live:offer', {}, 'offer');
  expect(JSON.parse(owner.send.mock.calls[0][0]).directTouch).toBe(true);
  const tap = { type: 'LIVE_POINTER', session, action: 'click', x: 0.25, y: 0.75 } as const;
  service.handle(owner, tap);
  service.handle(owner, { type: 'LIVE_ANSWER', session, sdp: 'v=0' });
  mockIpc.emit('live:status', {}, 'connected');
  service.handle(other, tap);
  service.handle(owner, { ...tap, session: 'cd'.repeat(16) });
  expect(mouse.moveToPreviewPoint).not.toHaveBeenCalled();
  jest.mocked(mouse.moveToPreviewPoint).mockReturnValueOnce(false);
  service.handle(owner, tap);
  expect(mouse.clickMouse).not.toHaveBeenCalled();
  service.handle(owner, tap);
  expect(mouse.moveToPreviewPoint).toHaveBeenCalledWith('9', 0.25, 0.75);
  service.handle(owner, { ...tap, action: 'right' });
  service.handle(owner, { ...tap, action: 'down' });
  service.handle(owner, { ...tap, action: 'move', x: 0.3 });
  expect(mouse.moveToPreviewPoint).toHaveBeenLastCalledWith('9', 0.3, 0.75);
  service.setLocked(true);
  service.handle(owner, tap);
  expect(jest.mocked(mouse.clickMouse).mock.calls).toEqual([
    ['left', 'click'], ['right', 'click'], ['left', 'down'], ['left', 'up'],
  ]);
});

it('rejects ambiguous displays and stops capture during desktop lock', async () => {
  (desktopCapturer.getSources as jest.Mock).mockResolvedValue([{ display_id: '' }]);
  service.handle(owner, start);
  await jest.advanceTimersByTimeAsync(0);
  expect(service.active).toBe(false);
  expect(mockWindow.loadFile).not.toHaveBeenCalled();
  service.handle(owner, start);
  service.setLocked(true);
  service.handle(owner, start);
  expect(service.active).toBe(false);
  expect(jest.getTimerCount()).toBe(0);
});
