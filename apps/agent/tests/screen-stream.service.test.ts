import { EventEmitter } from 'node:events';
import { desktopCapturer, screen } from 'electron';
import { MouseService } from '../src/mouse/mouse.service';
import { ScreenStreamService } from '../src/streaming/screen-stream.service';
import { PairingService } from '../src/websocket/pairing.service';

const mockIpc = Object.assign(new EventEmitter(), { handle: jest.fn() });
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
  screen: { getCursorScreenPoint: jest.fn(), getPrimaryDisplay: () => ({ id: 3 }), getAllDisplays: jest.fn(() => [
    { id: 9, label: 'Side', bounds: { x: -900, y: -300, width: 900, height: 1600 }, size: { width: 900, height: 1600 }, scaleFactor: 1.2 },
    { id: 3, label: 'Desk', bounds: { x: 0, y: 0, width: 1920, height: 1080 }, size: { width: 1920, height: 1080 }, scaleFactor: 1 },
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
  jest.mocked(screen.getCursorScreenPoint).mockReturnValue({ x: 0, y: 100 });
  mockWindow.removeAllListeners();
  mockWindow.webContents.removeAllListeners();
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
  expect(screen.getCursorScreenPoint).not.toHaveBeenCalled();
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

async function connectFollowing(followCursor = true) {
  (desktopCapturer.getSources as jest.Mock).mockResolvedValue([{ display_id: '3' }, { display_id: '9' }]);
  service.handle(owner, { ...start, followCursor });
  await jest.advanceTimersByTimeAsync(0);
  mockIpc.emit('live:offer', {}, 'offer');
  service.handle(owner, { type: 'LIVE_ANSWER', session, sdp: 'v=0' });
  mockIpc.emit('live:status', {}, 'connected');
}

it('streams changed positions only to the zoomed session owner on a single captured display', async () => {
  (desktopCapturer.getSources as jest.Mock).mockResolvedValue([{ display_id: '3' }]);
  service.handle(owner, start);
  await jest.advanceTimersByTimeAsync(0);
  mockIpc.emit('live:offer', {}, 'offer');
  expect(JSON.parse(owner.send.mock.calls[0][0]).trackCursor).toBe(true);
  service.handle(owner, { type: 'LIVE_ANSWER', session, sdp: 'v=0' });
  const track = { type: 'LIVE_TRACK_CURSOR', session, enabled: true } as const;
  mockIpc.emit('live:status', {}, 'connected');
  service.handle(other, track);
  service.handle(owner, { ...track, session: 'cd'.repeat(16) });
  const cursor = jest.mocked(screen.getCursorScreenPoint);
  jest.advanceTimersByTime(100);
  expect(cursor).not.toHaveBeenCalled();
  cursor.mockReturnValue({ x: 0, y: 0 });
  service.handle(owner, track);
  jest.advanceTimersByTime(200);
  expect(owner.send).toHaveBeenCalledTimes(2);
  expect(JSON.parse(owner.send.mock.calls[1][0])).toEqual({
    type: 'LIVE_CURSOR', session, displayId: '3', x: 0, y: 0,
  });
  cursor.mockReturnValue({ x: 1919, y: 1079 });
  jest.advanceTimersByTime(50);
  expect(JSON.parse(owner.send.mock.calls[2][0])).toMatchObject({ x: 1, y: 1 });
  service.handle(owner, { ...track, enabled: false });
  cursor.mockClear();
  jest.advanceTimersByTime(200);
  expect(cursor).not.toHaveBeenCalled();
  expect(other.send).not.toHaveBeenCalled();
});

it('tracks a pinned display without reporting the other monitor or changing the capture', async () => {
  await connectFollowing(false);
  const cursor = jest.mocked(screen.getCursorScreenPoint);
  cursor.mockReturnValue({ x: -250, y: -50 });
  service.handle(owner, { type: 'LIVE_TRACK_CURSOR', session, enabled: true });
  jest.advanceTimersByTime(250);
  expect(owner.send).toHaveBeenCalledTimes(1);
  expect(mockWindow.webContents.executeJavaScript).toHaveBeenCalledTimes(1);
  cursor.mockReturnValue({ x: 900, y: 300 });
  jest.advanceTimersByTime(50);
  expect(JSON.parse(owner.send.mock.calls[1][0])).toMatchObject({
    displayId: '3', x: 900 / 1919, y: 300 / 1079,
  });
  service.setLocked(true);
  expect(jest.getTimerCount()).toBe(0);
});

it('normalizes negative origins in display units after an automatic switch', async () => {
  await connectFollowing();
  service.handle(owner, { type: 'LIVE_TRACK_CURSOR', session, enabled: true });
  jest.mocked(screen.getCursorScreenPoint).mockReturnValue({ x: -450, y: 100 });
  await jest.advanceTimersByTimeAsync(200);
  expect(JSON.parse(owner.send.mock.calls[1][0])).toMatchObject({ type: 'LIVE_DISPLAY', displayId: '9' });
  expect(JSON.parse(owner.send.mock.calls[2][0])).toEqual({
    type: 'LIVE_CURSOR', session, displayId: '9', x: 450 / 899, y: 400 / 1599,
  });
});

it('follows a stable crossing in either direction without moving the mouse or accepting stale taps', async () => {
  await connectFollowing();
  const cursor = jest.mocked(screen.getCursorScreenPoint);
  const web = mockWindow.webContents;
  cursor.mockReturnValueOnce({ x: -1, y: 80 }); // brief edge jitter
  await jest.advanceTimersByTimeAsync(180);
  cursor.mockReturnValue({ x: -1, y: 1300 }); // below both monitors
  await jest.advanceTimersByTimeAsync(180);
  expect(web.executeJavaScript).toHaveBeenCalledTimes(1);
  cursor.mockReturnValue({ x: -1, y: -50 });
  await jest.advanceTimersByTimeAsync(120);
  expect(web.executeJavaScript).toHaveBeenLastCalledWith('switchLiveDisplay()', true);
  expect(JSON.parse(owner.send.mock.calls[1][0])).toEqual({
    type: 'LIVE_DISPLAY', session, displayId: '9', followCursor: true,
  });
  const handler = web.session.setDisplayMediaRequestHandler.mock.calls[0][0];
  const respond = jest.fn();
  handler({ frame: web.mainFrame, videoRequested: true }, respond);
  expect(respond).toHaveBeenCalledWith({ video: { display_id: '9' } });
  const tap = { type: 'LIVE_POINTER', session, action: 'click', x: 0.25, y: 0.5 } as const;
  service.handle(owner, { ...tap, displayId: '3' });
  service.handle(owner, tap);
  expect(mouse.clickMouse).not.toHaveBeenCalled();
  service.handle(owner, { ...tap, displayId: '9' });
  expect(mouse.moveToPreviewPoint).toHaveBeenCalledWith('9', 0.25, 0.5);
  cursor.mockReturnValue({ x: 0, y: 0 });
  await jest.advanceTimersByTimeAsync(240);
  expect(JSON.parse(owner.send.mock.calls[2][0]).displayId).toBe('3');
  expect(web.executeJavaScript).toHaveBeenCalledTimes(3);
  expect(mouse.moveToDisplay).not.toHaveBeenCalled();
  service.stop();
  expect(jest.getTimerCount()).toBe(0);
});

it('lets only the owner enable following and pauses it during direct drag', async () => {
  await connectFollowing(false);
  const enable = { type: 'LIVE_FOLLOW', session, enabled: true } as const;
  service.handle(other, enable);
  jest.mocked(screen.getCursorScreenPoint).mockReturnValue({ x: -2, y: 0 });
  await jest.advanceTimersByTimeAsync(240);
  expect(screen.getCursorScreenPoint).not.toHaveBeenCalled();
  service.handle(owner, enable);
  service.handle(owner, { type: 'LIVE_POINTER', session, displayId: '3', action: 'down', x: 0.2, y: 0 });
  await jest.advanceTimersByTimeAsync(240);
  expect(screen.getCursorScreenPoint).not.toHaveBeenCalled();
  service.handle(owner, { type: 'LIVE_POINTER', session, displayId: '3', action: 'up' });
  await jest.advanceTimersByTimeAsync(120);
  expect(JSON.parse(owner.send.mock.calls[2][0]).displayId).toBe('9');
  service.handle(owner, { ...enable, enabled: false });
  jest.mocked(screen.getCursorScreenPoint).mockReturnValue({ x: 0, y: 0 });
  await jest.advanceTimersByTimeAsync(240);
  expect(mockWindow.webContents.executeJavaScript).toHaveBeenCalledTimes(2);
});

it('keeps the original monitor and disables following if capture fails', async () => {
  await connectFollowing();
  mockWindow.webContents.executeJavaScript.mockRejectedValueOnce(new Error('capture failed'));
  jest.mocked(screen.getCursorScreenPoint).mockReturnValue({ x: -1, y: 0 });
  await jest.advanceTimersByTimeAsync(600);
  expect(JSON.parse(owner.send.mock.calls[1][0])).toEqual({
    type: 'LIVE_DISPLAY', session, displayId: '3', followCursor: false,
  });
  expect(mockWindow.webContents.executeJavaScript).toHaveBeenCalledTimes(2);
  expect(service.active).toBe(true);
});

it('serializes pending captures and discards a completed switch after lock', async () => {
  await connectFollowing();
  let finish!: () => void;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  mockWindow.webContents.executeJavaScript.mockReturnValueOnce(pending);
  jest.mocked(screen.getCursorScreenPoint).mockReturnValue({ x: -1, y: 0 });
  await jest.advanceTimersByTimeAsync(600);
  expect(mockWindow.webContents.executeJavaScript).toHaveBeenCalledTimes(2);
  service.handle(owner, { type: 'LIVE_POINTER', session, displayId: '3', action: 'click', x: 0, y: 0 });
  expect(mouse.clickMouse).not.toHaveBeenCalled();
  service.setLocked(true);
  finish();
  await jest.advanceTimersByTimeAsync(500);
  expect(JSON.parse(owner.send.mock.calls.at(-1)![0]).type).toBe('LIVE_ENDED');
  expect(jest.getTimerCount()).toBe(0);
});

it('delivers remote ICE settings only to the active capture frame and paired peer', async () => {
  const relay = { username: 'short-lived', credential: 'test-value' };
  service.fetchRelay = jest.fn(async () => ({ relay }));
  const remote = { ...owner, identity: { remote: true, accountId: 'user', phoneId: 'phone', sessionId: session } };
  (desktopCapturer.getSources as jest.Mock).mockResolvedValue([{ display_id: '3' }]);
  service.handle(remote, start);
  await jest.advanceTimersByTimeAsync(0);
  const [channel, ice] = mockIpc.handle.mock.calls[0];
  expect(channel).toBe('live:ice');
  expect(() => ice({ senderFrame: {} })).toThrow();
  const event = { senderFrame: mockWindow.webContents.mainFrame };
  expect(ice(event)[1]).toMatchObject(relay);
  expect(mockWindow.webContents.executeJavaScript).toHaveBeenLastCalledWith('startLive(true)', true);
  mockIpc.emit('live:offer', {}, 'offer');
  expect(JSON.parse(owner.send.mock.calls[0][0]).relay).toEqual(relay);
  service.stop();
  expect(() => ice(event)).toThrow();
});

it('keeps remote ICE requests off the LAN and closes failed remote capture', async () => {
  service.fetchRelay = jest.fn(async () => { throw new Error('service unavailable'); });
  (desktopCapturer.getSources as jest.Mock).mockResolvedValue([{ display_id: '3' }]);
  service.handle(owner, start);
  await jest.advanceTimersByTimeAsync(0);
  expect(service.fetchRelay).not.toHaveBeenCalled();
  service.stop();
  service.handle({ ...owner, identity: { remote: true, accountId: 'user', phoneId: 'phone', sessionId: session } }, start);
  await jest.advanceTimersByTimeAsync(0);
  expect(service.active).toBe(false);
  expect(service.fetchRelay).toHaveBeenCalledTimes(1);
  expect(mockWindow.webContents.executeJavaScript).toHaveBeenCalledTimes(1);
});
